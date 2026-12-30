const express = require('express');
const { getPage, pageMeta } = require('../lib/pagination');
const crypto = require('node:crypto');
const { currentRecipient, divideAudience, enqueueFlows, enqueueSupabaseFlows } = require('../lib/automation');
const { encrypt, decrypt, createPreferenceToken, signClickUrl } = require('../lib/crypto');
const { resolvePublicBaseUrl, appendMailPilotBranding, hasPaidFeature, ensureEmailCompatibility } = require('../lib/config');
const { sendGmailApi } = require('../lib/gmailApi');
const { sendOutlookApi } = require('../lib/outlookApi');
const { sendZohoApi } = require('../lib/zohoApi');
const { createIdempotencyMiddleware } = require('../middleware/idempotency');
const { logger } = require('../lib/logger');

function personalize(text, recipient, optOut, html = false) {
  const fields = {name:recipient.name,email:recipient.email,college:recipient.college,phone:recipient.phone,group:recipient.group};
  for (const [key,value] of Object.entries(recipient.custom || {})) {
    if (!Object.hasOwn(fields,key.toLowerCase()) && typeof value === 'string' && key !== 'settings') fields[key.toLowerCase()] = value;
  }
  return String(text || '').replace(/\{\{\s*([\w.-]+)\s*\}\}/g, (_,key) => {
    key = key.toLowerCase();
    if (key === 'unsubscribe_url') return optOut;
    const value = Object.hasOwn(fields,key) ? String(fields[key] ?? '') : '';
    return html ? value.replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';') : value;
  });
}

function createScheduleRunner(store, providers = { sendGmailApi, sendOutlookApi, sendZohoApi }) {
  let ticking = false;

  async function runScheduledItem(item) {
    const { owner, id } = item;
    if (item.status !== 'scheduled') return;
    item.status = 'sending';
    store.write(owner, 'schedule', item, id);

    const settings = store.read(owner, 'settings') || {};
    const hasGmail = Boolean(settings.gmailRefreshToken);
    const hasOutlook = Boolean(settings.outlookRefreshToken);
    const hasZoho = Boolean(settings.zohoRefreshToken);
    if (!hasGmail && !hasOutlook && !hasZoho) {
      item.status = 'failed';
      item.error = 'No 1-click email account connected (Gmail, Outlook, or Zoho).';
      item.finishedAt = new Date().toISOString();
      store.write(owner, 'schedule', item, id);
      return;
    }

    const baseUrl = item.baseUrl || resolvePublicBaseUrl(null);
    let sent = 0;
    let failed = 0;
    const recipients = Array.isArray(item.recipients) ? item.recipients : [];

    let skipped = 0;
    let paused = false;
    for (const [index,saved] of recipients.entries()) {
      if (item.flow && !store.read(owner,'flow',item.flow)?.active) {
        const remaining = recipients.slice(index);
        skipped += remaining.length;
        const flow = store.read(owner,'flow',item.flow);
        if (flow) {
          const released = new Set(remaining.map(r=>r.flowKey).filter(Boolean));
          store.write(owner,'flow',{...flow,enrolled:(flow.enrolled||[]).filter(key=>!released.has(key))},flow.id);
        }
        paused = true;
        break;
      }
      let recipient;
      try { recipient = await currentRecipient(store,item,saved); }
      catch { failed++; item.error = 'Could not verify recipient.'; continue; }
      if (!recipient) { skipped++; continue; }
      const design = saved.variant === 'B' && item.alternate ? item.alternate : item;
      const eventId = store.reserve(owner, recipient.email, design.subject, item.experiment || item.campaign || id, saved.variant || '');
      if (!eventId) { failed = recipients.length - sent - skipped; item.error = 'Monthly quota reached.'; break; }

      try {
        const ownerEmail = String(item.ownerEmail || item.fromEmail || settings.gmailEmail || settings.outlookEmail || settings.zohoEmail || settings.fromEmail || '').trim().toLowerCase();
        const optOutToken = createPreferenceToken(recipient.email, recipient.id, 'unsubscribe', {
          ownerId: owner,
          ownerEmail
        });
        const optOut = `${baseUrl}/unsubscribe.html?${new URLSearchParams({
          email: recipient.email,
          ...(recipient.id ? { id: recipient.id } : {}),
          token: optOutToken
        })}`;
        const subject = personalize(design.subject, recipient, optOut);
        let html = personalize(design.html, recipient, optOut, true);
        const trackingEnabled = hasPaidFeature(store, owner);
        if (trackingEnabled) {
          html = html.replace(/(<a\b[^>]*\bhref\s*=\s*["'])(https?:\/\/[^"']+)(["'])/gi, (m, p, raw, s) => {
            if (/\/unsubscribe\.html|\/track\/click|\/track\/open/i.test(raw)) return m;
            try {
              const decoded = raw.replace(/&amp;/g, '&');
              const sig = signClickUrl(eventId, decoded);
              const tracked = `${baseUrl}/track/click?event=${encodeURIComponent(eventId)}&url=${encodeURIComponent(decoded)}&sig=${encodeURIComponent(sig)}`.replace(/&/g, '&amp;');
              return `${p}${tracked}${s}`;
            } catch { return m; }
          });
        }
        if (settings.requireUnsubscribe !== false && !html.includes('/unsubscribe.html')) {
          const footer = `<div style="margin:24px auto 0;max-width:600px;padding:14px 16px;text-align:center;font-family:Arial,sans-serif;font-size:12px;color:#6b7280;border-top:1px solid #e5e7eb;">Don't want to receive these emails? <a href="${optOut}" style="color:#4b5563;text-decoration:underline;">Unsubscribe</a></div>`;
          html = html.includes('</body>') ? html.replace('</body>', `${footer}</body>`) : html + footer;
        }
        html = appendMailPilotBranding(html);
        if (trackingEnabled) {
          const pixel = `<img src="${baseUrl}/track/open?event=${eventId}" width="1" height="1" style="display:none;width:1px;height:1px;" alt="" />`;
          html = html.includes('</body>') ? html.replace('</body>', `${pixel}</body>`) : html + pixel;
        }
        html = ensureEmailCompatibility(html);

        const available = {'gmail-oauth':hasGmail,'outlook-oauth':hasOutlook,'zoho-oauth':hasZoho};
        const method = available[settings.sendMethod] ? settings.sendMethod : Object.keys(available).find(key => available[key]);
        if (method === 'outlook-oauth' && hasOutlook) {
          await providers.sendOutlookApi({
            accessToken: decrypt(settings.outlookAccessToken),
            refreshToken: decrypt(settings.outlookRefreshToken),
            expiresAt: settings.outlookTokenExpiry,
            onTokenRefresh: ({ accessToken, refreshToken, expiresAt }) => {
              const latest = store.read(owner, 'settings') || {};
              store.write(owner, 'settings', { ...latest, outlookAccessToken: encrypt(accessToken), ...(refreshToken ? { outlookRefreshToken: encrypt(refreshToken) } : {}), outlookTokenExpiry: expiresAt });
            },
            to: recipient.email, subject, html, unsubscribeUrl: optOut
          });
        } else if (method === 'zoho-oauth' && hasZoho) {
          await providers.sendZohoApi({
            accessToken: decrypt(settings.zohoAccessToken),
            refreshToken: decrypt(settings.zohoRefreshToken),
            expiresAt: settings.zohoTokenExpiry,
            accountId: settings.zohoAccountId,
            onTokenRefresh: ({ accessToken, expiresAt }) => {
              const latest = store.read(owner, 'settings') || {};
              store.write(owner, 'settings', { ...latest, zohoAccessToken: encrypt(accessToken), zohoTokenExpiry: expiresAt });
            },
            fromEmail: settings.zohoEmail || settings.fromEmail,
            to: recipient.email, subject, html
          });
        } else {
          await providers.sendGmailApi({
            accessToken: decrypt(settings.gmailAccessToken),
            refreshToken: decrypt(settings.gmailRefreshToken),
            expiresAt: settings.gmailTokenExpiry,
            onTokenRefresh: ({ accessToken, expiresAt }) => {
              const latest = store.read(owner, 'settings') || {};
              store.write(owner, 'settings', { ...latest, gmailAccessToken: encrypt(accessToken), gmailTokenExpiry: expiresAt });
            },
            fromName: String(
              settings.fromName ||
              settings.sigName ||
              settings.orgName ||
              item.ownerName ||
              (ownerEmail ? ownerEmail.split('@')[0] : '') ||
              'MailPilot Studio'
            ).trim(),
            fromEmail: settings.gmailEmail || settings.fromEmail,
            to: recipient.email, subject, html, unsubscribeUrl: optOut
          });
        }
        store.finish(eventId, true);
        sent++;
      } catch (err) {
        store.finish(eventId, false);
        failed++;
        item.lastError = err.message;
      }
      await new Promise(r => setTimeout(r, 350));
    }

    item.skippedCount = skipped;
    item.status = failed ? (sent ? 'partial' : 'failed') : (paused ? 'partial' : 'completed');
    if (paused) item.error = 'Sequence paused. Unsent members can catch up after resume.';
    item.sentCount = sent;
    item.failedCount = failed;
    item.finishedAt = new Date().toISOString();
    store.write(owner, 'schedule', item, id);
  }

  return async function runDueSchedules() {
    if (ticking) return;
    ticking = true;
    try {
      const now = Date.now();
      enqueueFlows(store,now);
      await enqueueSupabaseFlows(store,now);
      const all = store.items(null, 'schedule');
      for (const item of all) {
        if (item.status === 'scheduled' && item.sendAt && Date.parse(item.sendAt) <= now) {
          const current = store.read(item.owner,'schedule',item.id);
          if (current?.status === 'scheduled' && Date.parse(current.sendAt) <= Date.now()) await runScheduledItem(current);
        }
      }
    } catch (err) {
      logger.error('schedule_runner_failed', { error_name: err?.name || 'Error', error_code: err?.code });
    } finally {
      ticking = false;
    }
  };
}

function createScheduleRouter(store, requireAuth, startTimer = true) {
  const router = express.Router();
  const idempotency = createIdempotencyMiddleware();
  if (startTimer) {
    const timer = setInterval(createScheduleRunner(store),30000);
    timer.unref();
  }

  router.get('/api/schedules', requireAuth, (req, res) => {
    const page = getPage(req);
    const result = store.itemsPage(req.user.id, 'schedule', page.limit, page.offset, 'sendAt', false);
    const data = result.data.map(({ html, recipients, alternate, lastError, ...rest }) => ({ ...rest, variantB:alternate?.subject, recipientCount: Array.isArray(recipients) ? recipients.length : 0 }));
    res.json({ success: true, data, pagination: pageMeta(result.total, page) });
  });

  router.post('/api/schedules', requireAuth, idempotency, (req, res) => {
    if (!hasPaidFeature(store, req.user.id)) {
      return res.status(403).json({
        success: false,
        code: 'PLAN_REQUIRED',
        error: 'Scheduled broadcasts and A/B testing require Campaign tools (₹449/30 days) or Unlimited.'
      });
    }
    const subject = String(req.body?.subject || '').trim().slice(0, 180);
    const html = String(req.body?.html || '');
    const sendAtRaw = String(req.body?.sendAt || '');
    const sendAtMs = Date.parse(sendAtRaw);
    const raw = req.body?.recipients;
    if (!Array.isArray(raw) || raw.length > 5000 || raw.some(r => !r || typeof r.id !== 'string' || !r.id ||
        typeof r.email !== 'string' || !/^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/.test(r.email))) {
      return res.status(400).json({success:false,error:'Choose up to 5,000 saved contacts.'});
    }
    const recipients = [...new Map(raw.map(r => [r.email.toLowerCase(),{id:r.id,email:r.email}])).values()];
    const alt = req.body?.alternate;
    const alternate = alt && {subject:String(alt.subject || '').trim().slice(0,180),html:typeof alt.html === 'string' ? alt.html : ''};
    if (alternate && (recipients.length < 2 || !alternate.subject || !alternate.html)) {
      return res.status(400).json({success:false,error:'A/B tests need two recipients and two designs.'});
    }
    if (!subject || !html) return res.status(400).json({ success: false, error: 'Subject and email content are required.' });
    if (html.length > 500000 || (alternate?.html && alternate.html.length > 500000)) {
      return res.status(413).json({ success: false, error: 'Email HTML is too large (max 500 KB).' });
    }
    if (!recipients.length) return res.status(400).json({ success: false, error: 'Select at least one recipient.' });
    if (!Number.isFinite(sendAtMs) || sendAtMs <= Date.now()) {
      return res.status(400).json({ success: false, error: 'Choose a valid future date and time.' });
    }

    const id = 'sch_' + crypto.randomBytes(6).toString('hex');
    const record = {
      id,
      owner: req.user.id,
      subject,
      html,
      recipients: alternate ? divideAudience(recipients) : recipients,
      sender: req.user.email,
      campaign: String(req.body.campaign || '').slice(0,120),
      group: String(req.body.group || '').slice(0,100),
      requireConsent: req.body.requireConsent === true,
      ...(alternate ? {alternate, experiment:id} : {}),
      sendAt: new Date(sendAtMs).toISOString(),
      baseUrl: resolvePublicBaseUrl(req),
      status: 'scheduled',
      sentCount: 0,
      failedCount: 0,
      createdAt: new Date().toISOString()
    };
    store.write(req.user.id, 'schedule', record, id);
    res.json({
      success: true,
      schedule: { id, subject, sendAt: record.sendAt, status: record.status, recipientCount: record.recipients.length }
    });
  });

  router.post('/api/schedules/:id', requireAuth, idempotency, (req,res) => {
    if (!hasPaidFeature(store, req.user.id)) {
      return res.status(403).json({
        success: false,
        code: 'PLAN_REQUIRED',
        error: 'Scheduled broadcasts require Campaign tools (₹449/30 days) or Unlimited.'
      });
    }
    const item = store.read(req.user.id,'schedule',req.params.id);
    if (item?.status !== 'scheduled') return res.status(409).json({success:false,error:'Only pending schedules can be changed.'});
    const at = Date.parse(req.body.sendAt);
    if (!(at > Date.now())) return res.status(400).json({success:false,error:'Choose a future time.'});
    store.write(req.user.id,'schedule',{...item,sendAt:new Date(at).toISOString()},item.id);
    res.json({success:true});
  });

  router.delete('/api/schedules/:id', requireAuth, (req, res) => {
    if (store.read(req.user.id,'schedule',req.params.id)?.status === 'sending') {
      return res.status(409).json({success:false,error:'This broadcast is already in progress.'});
    }
    if (!store.removeItem(req.user.id, 'schedule', String(req.params.id || ''))) {
      return res.status(404).json({ success: false, error: 'Scheduled broadcast not found.' });
    }
    res.json({ success: true });
  });

  return router;
}

module.exports = { createScheduleRouter, createScheduleRunner };
