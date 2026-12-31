const express = require('express');
const { SUPABASE_URL, LOCAL_CAMPAIGNS, resolvePublicBaseUrl, isLocalUrl, appendMailPilotBranding, hasPaidFeature, ensureEmailCompatibility } = require('../lib/config');
const { encrypt, decrypt, createPreferenceToken, signClickUrl, verifyClickUrl } = require('../lib/crypto');
const { sendGmailApi } = require('../lib/gmailApi');
const { sendOutlookApi } = require('../lib/outlookApi');
const { sendZohoApi } = require('../lib/zohoApi');
const {
  validateSmtpHost,
  getPooledTransporter,
  detectHttpApiProvider,
  formatSmtpError,
  sendMailercloudREST,
  sendBrevoREST,
  sendResendREST,
  sendSendGridREST
} = require('../lib/smtp');
const { getSupabaseHeaders, isAdminUser } = require('../middleware/auth');
const { legacyMembers } = require('./members');
const { getPage, pageMeta } = require('../lib/pagination');
const { createIdempotencyMiddleware } = require('../middleware/idempotency');
const { logger } = require('../lib/logger');

const TRACKING_PIXEL = Buffer.from(
  'R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7',
  'base64'
);

function createSendRouter(store, requireAuth, sendLimiter) {
  const router = express.Router();
  const idempotency = createIdempotencyMiddleware({
    required: true,
    persistentStore: store,
    forcePersistentStore: true,
    unavailableMessage: 'Email sending is temporarily unavailable. Please try again shortly.',
    resultUnavailableMessage: 'The email may have been sent, but its result could not be saved. Check Sent activity before trying again.'
  });

  router.get('/track/open', (req, res) => {
    if (typeof req.query.event === 'string') store.open(req.query.event);
    res.writeHead(200, {
      'Content-Type': 'image/gif',
      'Content-Length': TRACKING_PIXEL.length,
      'Cross-Origin-Resource-Policy': 'cross-origin',
      'Cache-Control': 'no-store, no-cache, must-revalidate, private',
      'Pragma': 'no-cache',
      'Expires': '0'
    });
    res.end(TRACKING_PIXEL);
  });

  router.get('/track/click', (req, res) => {
    const eventId = typeof req.query.event === 'string' ? req.query.event.trim() : '';
    const targetUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    const sig = typeof req.query.sig === 'string' ? req.query.sig.trim() : '';
    if (!verifyClickUrl(eventId, targetUrl, sig)) {
      return res.status(400).send('Invalid or expired link.');
    }
    try {
      store.click(eventId, targetUrl);
    } catch { /* never block redirect */ }
    return res.redirect(302, targetUrl);
  });

  router.get('/stats', requireAuth, (req, res) => {
    const page = getPage(req);
    const trackingEnabled = hasPaidFeature(store, req.user.id);
    const { data: rawLogs, total } = store.logsPage(req.user.id, page.limit, page.offset);
    const logs = trackingEnabled ? rawLogs : rawLogs.filter(l => l.type !== 'open' && l.type !== 'click');
    const counts = store.logSummary(req.user.id);
    const totalSent = counts.totalSent || 0;
    const totalOpens = trackingEnabled ? (counts.totalOpens || 0) : 0;
    const totalClicks = trackingEnabled ? (counts.totalClicks || 0) : 0;
    const uniqueSent = counts.uniqueSent || totalSent;
    const uniqueOpens = trackingEnabled ? (counts.uniqueOpens || 0) : 0;
    const uniqueClicks = trackingEnabled ? (counts.uniqueClicks || 0) : 0;

    res.status(200).json({
      success: true,
      trackingUnlocked: trackingEnabled,
      summary: {
        totalSent,
        uniqueSent,
        totalOpens,
        uniqueOpens,
        totalClicks,
        uniqueClicks,
        openRate: trackingEnabled && (totalSent || uniqueSent) > 0 ? Math.min(100, Math.round((uniqueOpens / (totalSent || uniqueSent)) * 100)) : 0,
        clickRate: trackingEnabled && (totalSent || uniqueSent) > 0 ? Math.min(100, Math.round((uniqueClicks / (totalSent || uniqueSent)) * 100)) : 0
      },
      logs,
      pagination: pageMeta(trackingEnabled ? total : logs.length, page)
    });
  });

  router.post('/clear-stats', requireAuth, (req, res) => {
    store.clear(req.user.id);
    res.status(200).json({ success: true, message: 'All statistics cleared.' });
  });

  router.post('/send', requireAuth, sendLimiter, idempotency, async (req, res) => {
    const {
      host, port, user, pass, fromName, fromEmail,
      to, subject, html, trackingBaseUrl, campaignId, table = 'users'
    } = req.body;

    if (typeof to !== 'string' || !/^[^\s@,;<>:"]+@[^\s@,;<>:"]+\.[^\s@,;<>:"]+$/.test(to) ||
        typeof subject !== 'string' || !subject.trim() || typeof html !== 'string' || !html ||
        (pass && typeof pass !== 'string') || (campaignId && typeof campaignId !== 'string') || table !== 'users') {
      return res.status(400).json({ success: false, error: 'Missing parameters or recipient details.' });
    }

    let hostVal = host;
    let portVal = port;
    let userVal = user;
    let passVal = pass === '••••••••' ? '' : pass;
    let fromNameVal = fromName;
    let fromEmailVal = fromEmail;

    const settings = store.read(req.user.id, 'settings') || {};
    const globalSmtp = {
      host: settings.smtpHost,
      port: settings.smtpPort,
      user: settings.smtpUser,
      pass: decrypt(settings.smtpPass),
      fromName: settings.fromName,
      fromEmail: settings.fromEmail
    };

    let campaign = null;
    if (campaignId) {
      try {
        if (LOCAL_CAMPAIGNS) {
          campaign = store.read(req.user.id, 'campaign', campaignId);
        } else {
          const query = new URLSearchParams({ id: 'eq.' + campaignId, user_id: 'eq.' + req.user.id });
          const response = await fetch(`${SUPABASE_URL}/rest/v1/campaigns?${query}`, {
            headers: getSupabaseHeaders(req)
          });
          if (!response.ok) throw new Error();
          [campaign] = await response.json();
        }
      } catch {
        return res.status(503).json({ success: false, error: 'Cannot verify campaign. Try again.' });
      }
      if (!campaign) return res.status(404).json({ success: false, error: 'Save the campaign before sending.' });
    }

    const campaignSmtp = campaign ? {
      host: campaign.smtp_host,
      port: campaign.smtp_port,
      user: campaign.smtp_user,
      pass: decrypt(campaign.smtp_pass),
      fromName: campaign.smtp_from_name,
      fromEmail: campaign.smtp_from_email
    } : {};

    if (campaignSmtp.pass && campaignSmtp.pass !== '••••••••') {
      passVal = campaignSmtp.pass;
      hostVal = campaignSmtp.host || hostVal;
      portVal = campaignSmtp.port || portVal;
      userVal = campaignSmtp.user || userVal;
      fromNameVal = campaignSmtp.fromName || fromNameVal;
      fromEmailVal = campaignSmtp.fromEmail || fromEmailVal;
    } else if (globalSmtp.pass) {
      passVal = globalSmtp.pass;
      hostVal = globalSmtp.host || hostVal;
      portVal = globalSmtp.port || portVal;
      userVal = globalSmtp.user || userVal;
      fromNameVal = globalSmtp.fromName || fromNameVal;
      fromEmailVal = globalSmtp.fromEmail || fromEmailVal;
    }

    if (pass && pass !== '••••••••') {
      passVal = pass;
      hostVal = host || hostVal;
      portVal = port || portVal;
      userVal = user || userVal;
      fromNameVal = fromName || fromNameVal;
      fromEmailVal = fromEmail || fromEmailVal;
    }

    const hasGmailOAuth = Boolean(settings.gmailRefreshToken);
    const hasOutlookOAuth = Boolean(settings.outlookRefreshToken);
    const hasZohoOAuth = Boolean(settings.zohoRefreshToken);
    const explicitManualPass = Boolean(pass && pass !== '••••••••');
    const preferredMethod = settings.sendMethod || (hasGmailOAuth ? 'gmail-oauth' : (hasOutlookOAuth ? 'outlook-oauth' : (hasZohoOAuth ? 'zoho-oauth' : '')));
    const useOutlookApi = !explicitManualPass && hasOutlookOAuth && (preferredMethod === 'outlook-oauth' || (!hasGmailOAuth && !hasZohoOAuth));
    const useZohoApi = !explicitManualPass && !useOutlookApi && hasZohoOAuth && (preferredMethod === 'zoho-oauth' || !hasGmailOAuth);
    const useGmailApi = !explicitManualPass && !useOutlookApi && !useZohoApi && hasGmailOAuth;

    if (passVal && (passVal.startsWith('enc:') || passVal.startsWith('gcm:'))) {
      passVal = decrypt(passVal);
    }

    if (!useGmailApi && !useOutlookApi && !useZohoApi) {
      if (!passVal || passVal === '••••••••') {
        return res.status(400).json({
          success: false,
          error: 'Connect Gmail, Outlook, or Zoho in Settings, or enter SMTP credentials before sending.'
        });
      }

      if (!hostVal || !userVal) {
        return res.status(400).json({ success: false, error: 'Missing SMTP host or username.' });
      }
    }

    if (campaign) {
      try {
        const id = req.body.memberId;
        if (id != null && typeof id !== 'string') {
          return res.status(400).json({ success: false, error: 'Invalid member.' });
        }
        let member = store.recipient(req.user, false, to, id);
        if (!member && !id?.startsWith('mp_')) {
          [member] = await legacyMembers(req, { email: 'eq.' + to, ...(id ? { id: 'eq.' + id } : {}) }, true);
        }
        if (!member || member.is_deleted || member.custom?.user_hidden || member.custom?.unsubscribed) {
          return res.status(400).json({ success: false, error: 'Recipient is unavailable or unsubscribed.' });
        }
        if (campaign.audience_filter === 'group' && member.group !== campaign.audience_group) {
          return res.status(400).json({ success: false, error: 'Recipient is outside the selected group.' });
        }
        if (campaign.audience_filter === 'selected' &&
            (!Array.isArray(campaign.audience_selected_ids) ||
             !campaign.audience_selected_ids.map(String).includes(String(member.id)))) {
          return res.status(400).json({ success: false, error: 'Recipient is outside this campaign’s selected member list.' });
        }
      } catch {
        return res.status(503).json({ success: false, error: 'Cannot verify recipient group.' });
      }
    }

    if (id !== 'test' && store.isBounceSuppressed(req.user.id, to)) {
      return res.status(422).json({
        success: false,
        code: 'BOUNCE_SUPPRESSED',
        error: 'Skipped — this address bounced 3 times and is suppressed to protect your sender reputation.'
      });
    }

    const eventId = store.reserve(req.user.id, to, subject, campaignId || '');
    if (!eventId) {
      return res.status(429).json({
        success: false,
        code: 'PLAN_LIMIT',
        error: 'Monthly email limit reached. Review your plan.'
      });
    }

    const respond = (status, result) => {
      const ok = result.success === true;
      store.finish(eventId, ok);
      if (ok) {
        try { store.clearBounce(req.user.id, to); } catch {}
        if (id !== 'test') { try { store.maybeRewardReferralOnSend(req.user.id); } catch {} }
      } else if (id !== 'test') {
        try { store.recordBounceFailure(req.user.id, to); } catch {}
      }
      return res.status(status).json(result);
    };

    const baseUrl = resolvePublicBaseUrl(req, trackingBaseUrl);
    if (isLocalUrl(baseUrl)) {
      logger.warn('email_tracking_base_url_is_local');
    }

    const trackingPixelUrl = `${baseUrl}/track/open?event=${eventId}`;
    const trackingPixelTag = `<img src="${trackingPixelUrl}" width="1" height="1" style="display:none;width:1px;height:1px;" alt="" />`;

    let optOutToken;
    try {
      optOutToken = createPreferenceToken(to, req.body.memberId, 'unsubscribe', {
        ownerId: req.user.id,
        ownerEmail: req.user.email
      });
    } catch {
      return respond(503, { success: false, error: 'Preference signing is not configured.' });
    }
    const optOut = `${baseUrl}/unsubscribe.html?${new URLSearchParams({
      email: to,
      ...(req.body.memberId ? { id: req.body.memberId } : {}),
      token: optOutToken
    })}`;
    const oneClickOptOut = `${baseUrl}/api/unsubscribe?${new URLSearchParams({
      token: optOutToken,
      table: 'users'
    })}`;

    // Replace both {{unsubscribe_url}} placeholders and any accidentally hardcoded localhost unsubscribe URLs
    let trackedHtml = html
      .replace(/\{\{unsubscribe_url\}\}/gi, () => optOut)
      .replace(/https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?\/unsubscribe\.html(?:\?[^"'\s<>]*)?/gi, () => optOut);

    const trackingEnabled = hasPaidFeature(store, req.user.id);
    // Rewrite outbound http(s) anchor links through HMAC-signed click tracker (paid plans only)
    if (trackingEnabled) {
      trackedHtml = trackedHtml.replace(
        /(<a\b[^>]*\bhref\s*=\s*["'])(https?:\/\/[^"']+)(["'])/gi,
        (match, prefix, rawHref, suffix) => {
          if (/\/unsubscribe\.html|\/track\/click|\/track\/open/i.test(rawHref)) return match;
          try {
            const decoded = rawHref.replace(/&amp;/g, '&');
            const parsed = new URL(decoded);
            if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return match;
            const sig = signClickUrl(eventId, decoded);
            const tracked = `${baseUrl}/track/click?event=${encodeURIComponent(eventId)}&url=${encodeURIComponent(decoded)}&sig=${encodeURIComponent(sig)}`.replace(/&/g, '&amp;');
            return `${prefix}${tracked}${suffix}`;
          } catch {
            return match;
          }
        }
      );
    }

    // Compliance: auto-append an unsubscribe footer when enabled and missing
    if (settings.requireUnsubscribe !== false && !trackedHtml.includes('/unsubscribe.html')) {
      const unsubFooter = `<div style="margin:24px auto 0;max-width:600px;padding:14px 16px;text-align:center;font-family:Arial,sans-serif;font-size:12px;color:#6b7280;border-top:1px solid #e5e7eb;">Don't want to receive these emails? <a href="${optOut}" style="color:#4b5563;text-decoration:underline;">Unsubscribe</a></div>`;
      if (trackedHtml.includes('</body>')) {
        trackedHtml = trackedHtml.replace('</body>', `${unsubFooter}</body>`);
      } else {
        trackedHtml += unsubFooter;
      }
    }

    // Always include subtle MailPilot Studio · Powered by Ascent Circle footer branding
    trackedHtml = appendMailPilotBranding(trackedHtml);

    if (trackingEnabled) {
      if (trackedHtml.includes('</body>')) {
        trackedHtml = trackedHtml.replace('</body>', `${trackingPixelTag}</body>`);
      } else {
        trackedHtml += trackingPixelTag;
      }
    }
    trackedHtml = ensureEmailCompatibility(trackedHtml);

    const realUserName = String(
      fromNameVal ||
      settings.fromName ||
      settings.sigName ||
      settings.orgName ||
      req.user.user_metadata?.full_name ||
      req.user.user_metadata?.name ||
      (req.user.email ? req.user.email.split('@')[0] : '') ||
      'MailPilot Studio'
    ).trim();

    const mailOptions = {
      from: `"${realUserName}" <${fromEmailVal || userVal}>`,
      to,
      subject,
      html: trackedHtml,
      headers: {
        'List-Unsubscribe': `<${oneClickOptOut}>`,
        'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click'
      }
    };

    // 0. 1-Click Gmail API (Google OAuth 2.0 over HTTPS port 443 — works on Render Free!)
    if (useGmailApi) {
      try {
        const gmailFromEmail = settings.gmailEmail || fromEmailVal || userVal;
        const info = await sendGmailApi({
          accessToken: decrypt(settings.gmailAccessToken),
          refreshToken: decrypt(settings.gmailRefreshToken),
          expiresAt: settings.gmailTokenExpiry,
          onTokenRefresh: ({ accessToken, expiresAt }) => {
            const latest = store.read(req.user.id, 'settings') || {};
            store.write(req.user.id, 'settings', {
              ...latest,
              gmailAccessToken: encrypt(accessToken),
              gmailTokenExpiry: expiresAt
            });
          },
          fromName: realUserName,
          fromEmail: gmailFromEmail,
          to,
          subject,
          html: trackedHtml,
          unsubscribeUrl: oneClickOptOut
        });
        return respond(200, { success: true, messageId: info.id, transport: 'gmail-api' });
      } catch (error) {
        logger.error('gmail_api_send_failed', { error_name: error?.name || 'Error', error_code: error?.code });
        const admin = isAdminUser(req);
        let publicMsg = error.message;
        if (!admin) {
          if (/has not been used|is disabled|PERMISSION_DENIED/i.test(error.message)) {
            publicMsg = 'Gmail sending is temporarily unavailable. Please contact your administrator.';
          } else if (/expired|revoked|invalid_grant/i.test(error.message)) {
            publicMsg = 'Your Gmail connection expired. Please open Settings and reconnect Gmail.';
          } else if (/quota|rate limit|limit exceeded/i.test(error.message)) {
            publicMsg = 'Your Gmail daily sending limit was reached. Please try again later.';
          } else {
            publicMsg = 'Could not send via Gmail right now. Please try again shortly.';
          }
        }
        return respond(500, { success: false, error: publicMsg });
      }
    }

    // 0b. 1-Click Outlook / Microsoft 365 Graph API (HTTPS port 443)
    if (useOutlookApi) {
      try {
        const info = await sendOutlookApi({
          accessToken: decrypt(settings.outlookAccessToken),
          refreshToken: decrypt(settings.outlookRefreshToken),
          expiresAt: settings.outlookTokenExpiry,
          onTokenRefresh: ({ accessToken, refreshToken, expiresAt }) => {
            const latest = store.read(req.user.id, 'settings') || {};
            store.write(req.user.id, 'settings', {
              ...latest,
              outlookAccessToken: encrypt(accessToken),
              ...(refreshToken ? { outlookRefreshToken: encrypt(refreshToken) } : {}),
              outlookTokenExpiry: expiresAt
            });
          },
          to,
          subject,
          html: trackedHtml,
          unsubscribeUrl: oneClickOptOut
        });
        return respond(200, { success: true, messageId: info.id, transport: 'outlook-api' });
      } catch (error) {
        logger.error('outlook_api_send_failed', { error_name: error?.name || 'Error', error_code: error?.code });
        const admin = isAdminUser(req);
        let publicMsg = error.message;
        if (!admin) {
          if (/expired|revoked|invalid_grant/i.test(error.message)) {
            publicMsg = 'Your Outlook connection expired. Please open Settings and reconnect Outlook.';
          } else if (/throttl|rate limit|quota/i.test(error.message)) {
            publicMsg = 'Your Outlook sending limit was reached. Please try again later.';
          } else {
            publicMsg = 'Could not send via Outlook right now. Please try again shortly.';
          }
        }
        return respond(500, { success: false, error: publicMsg });
      }
    }

    // 0c. 1-Click Zoho Mail REST API (HTTPS port 443)
    if (useZohoApi) {
      try {
        const info = await sendZohoApi({
          accessToken: decrypt(settings.zohoAccessToken),
          refreshToken: decrypt(settings.zohoRefreshToken),
          expiresAt: settings.zohoTokenExpiry,
          accountId: settings.zohoAccountId,
          onTokenRefresh: ({ accessToken, expiresAt }) => {
            const latest = store.read(req.user.id, 'settings') || {};
            store.write(req.user.id, 'settings', {
              ...latest,
              zohoAccessToken: encrypt(accessToken),
              zohoTokenExpiry: expiresAt
            });
          },
          fromEmail: settings.zohoEmail || fromEmailVal || userVal,
          to,
          subject,
          html: trackedHtml
        });
        return respond(200, { success: true, messageId: info.id, transport: 'zoho-api' });
      } catch (error) {
        logger.error('zoho_api_send_failed', { error_name: error?.name || 'Error', error_code: error?.code });
        const admin = isAdminUser(req);
        return respond(500, {
          success: false,
          error: admin ? error.message : 'Could not send via Zoho Mail right now. Please reconnect Zoho in Settings or try again.'
        });
      }
    }

    // 1. HTTPS API providers (work on port 443 even when SMTP ports 587/465 are blocked, e.g. Render Free)
    const apiProvider = detectHttpApiProvider(passVal);
    if (apiProvider === 'brevo') {
      try {
        const info = await sendBrevoREST(passVal.trim(), {
          fromName: realUserName,
          fromEmail: fromEmailVal || userVal,
          to,
          subject,
          html: trackedHtml,
          unsubscribeUrl: oneClickOptOut
        });
        return respond(200, { success: true, messageId: info.messageId || 'Brevo-API' });
      } catch (error) {
        logger.error('brevo_dispatch_failed', { error_name: error?.name || 'Error', error_code: error?.code });
        return respond(500, { success: false, error: error.message });
      }
    }
    if (apiProvider === 'resend') {
      try {
        const info = await sendResendREST(passVal.trim(), {
          fromName: realUserName,
          fromEmail: fromEmailVal || userVal,
          to,
          subject,
          html: trackedHtml,
          unsubscribeUrl: oneClickOptOut
        });
        return respond(200, { success: true, messageId: info.id || 'Resend-API' });
      } catch (error) {
        logger.error('resend_dispatch_failed', { error_name: error?.name || 'Error', error_code: error?.code });
        return respond(500, { success: false, error: error.message });
      }
    }
    if (apiProvider === 'sendgrid') {
      try {
        await sendSendGridREST(passVal.trim(), {
          fromName: realUserName,
          fromEmail: fromEmailVal || userVal,
          to,
          subject,
          html: trackedHtml,
          unsubscribeUrl: oneClickOptOut
        });
        return respond(200, { success: true, messageId: 'SendGrid-API' });
      } catch (error) {
        logger.error('sendgrid_dispatch_failed', { error_name: error?.name || 'Error', error_code: error?.code });
        return respond(500, { success: false, error: error.message });
      }
    }

    // 2. Mailercloud REST API key (starts with uFUEB-)
    if (apiProvider === 'mailercloud') {
      try {
        const payload = {
          from: fromEmailVal || userVal,
          from_name: realUserName,
          sender_email: fromEmailVal || userVal,
          sender_id: fromEmailVal || userVal,
          to,
          email: to,
          subject,
          body: trackedHtml,
          html: trackedHtml
        };
        const info = await sendMailercloudREST(passVal, payload);
        return respond(200, { success: true, messageId: info.message_id || 'Mailercloud-REST-API' });
      } catch (error) {
        logger.warn('mailercloud_rest_dispatch_failed_using_smtp_fallback', { error_name: error?.name || 'Error', error_code: error?.code });
        try {
          const transporter = getPooledTransporter({
            host: 'smtp.mailercloud.com',
            port: 587,
            secure: false,
            user: userVal,
            pass: passVal
          });
          const info = await transporter.sendMail(mailOptions);
          return respond(200, { success: true, messageId: info.messageId });
        } catch (smtpError) {
          logger.error('mailercloud_smtp_fallback_failed', { error_name: smtpError?.name || 'Error', error_code: smtpError?.code });
          return respond(500, {
            success: false,
            error: `Mailercloud dispatch failed: ${formatSmtpError(smtpError, isAdminUser(req))}`,
            code: smtpError.code
          });
        }
      }
    }

    // 3. Standard pooled SMTP
    try {
      await validateSmtpHost(hostVal);
      const transporter = getPooledTransporter({
        host: hostVal,
        port: portVal,
        user: userVal,
        pass: passVal
      });
      const info = await transporter.sendMail(mailOptions);
      return respond(200, { success: true, messageId: info.messageId });
    } catch (error) {
      logger.error('email_send_failed', { error_name: error?.name || 'Error', error_code: error?.code });
      const isValidation = /SMTP host|Missing SMTP/.test(error.message);
      return respond(isValidation ? 400 : 500, {
        success: false,
        error: isValidation ? error.message : formatSmtpError(error, isAdminUser(req)),
        code: error.code
      });
    }
  });

  return router;
}

module.exports = { createSendRouter };
