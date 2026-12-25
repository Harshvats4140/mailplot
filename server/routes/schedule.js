const express = require('express');
const crypto = require('node:crypto');
const { decrypt, createPreferenceToken, signClickUrl } = require('../lib/crypto');
const { resolvePublicBaseUrl } = require('../lib/config');
const { sendGmailApi } = require('../lib/gmailApi');
const { sendOutlookApi } = require('../lib/outlookApi');
const { sendZohoApi } = require('../lib/zohoApi');

function personalize(text, recipient, optOut) {
  return String(text || '')
    .replace(/\{\{Name\}\}/gi, recipient.name || '')
    .replace(/\{\{Email\}\}/gi, recipient.email || '')
    .replace(/\{\{College\}\}/gi, recipient.college || '')
    .replace(/\{\{Phone\}\}/gi, recipient.phone || '')
    .replace(/\{\{Group\}\}/gi, recipient.group || '')
    .replace(/\{\{unsubscribe_url\}\}/gi, optOut);
}

function createScheduleRouter(store, requireAuth) {
  const router = express.Router();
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

    for (const recipient of recipients) {
      if (!recipient?.email) { failed++; continue; }
      const eventId = store.reserve(owner, recipient.email, item.subject);
      if (!eventId) { failed++; item.error = 'Monthly quota reached.'; break; }

      try {
        const optOutToken = createPreferenceToken(recipient.email, recipient.id, 'unsubscribe');
        const optOut = `${baseUrl}/unsubscribe.html?${new URLSearchParams({
          email: recipient.email,
          ...(recipient.id ? { id: recipient.id } : {}),
          token: optOutToken
        })}`;
        const subject = personalize(item.subject, recipient, optOut);
        let html = personalize(item.html, recipient, optOut);
        html = html.replace(/(<a\b[^>]*\bhref\s*=\s*["'])(https?:\/\/[^"']+)(["'])/gi, (m, p, raw, s) => {
          if (/\/unsubscribe\.html|\/track\/click|\/track\/open/i.test(raw)) return m;
          try {
            const decoded = raw.replace(/&amp;/g, '&');
            const sig = signClickUrl(eventId, decoded);
            return `${p}${baseUrl}/track/click?event=${encodeURIComponent(eventId)}&url=${encodeURIComponent(decoded)}&sig=${encodeURIComponent(sig)}${s}`;
          } catch { return m; }
        });
        if (settings.requireUnsubscribe !== false && !html.includes('/unsubscribe.html')) {
          const footer = `<div style="margin:24px auto 0;max-width:600px;padding:14px 16px;text-align:center;font-family:Arial,sans-serif;font-size:12px;color:#6b7280;border-top:1px solid #e5e7eb;">Don't want to receive these emails? <a href="${optOut}" style="color:#4b5563;text-decoration:underline;">Unsubscribe</a></div>`;
          html = html.includes('</body>') ? html.replace('</body>', `${footer}</body>`) : html + footer;
        }
        const pixel = `<img src="${baseUrl}/track/open?event=${eventId}" width="1" height="1" style="display:none;width:1px;height:1px;" alt="" />`;
        html = html.includes('</body>') ? html.replace('</body>', `${pixel}</body>`) : html + pixel;

        const method = settings.sendMethod || (hasGmail ? 'gmail-oauth' : (hasOutlook ? 'outlook-oauth' : 'zoho-oauth'));
        if (method === 'outlook-oauth' && hasOutlook) {
          await sendOutlookApi({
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
          await sendZohoApi({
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
          await sendGmailApi({
            accessToken: decrypt(settings.gmailAccessToken),
            refreshToken: decrypt(settings.gmailRefreshToken),
            expiresAt: settings.gmailTokenExpiry,
            onTokenRefresh: ({ accessToken, expiresAt }) => {
              const latest = store.read(owner, 'settings') || {};
              store.write(owner, 'settings', { ...latest, gmailAccessToken: encrypt(accessToken), gmailTokenExpiry: expiresAt });
            },
            fromName: settings.fromName || 'MailPilot Studio',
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

    item.status = sent > 0 || failed === 0 ? 'completed' : 'failed';
    item.sentCount = sent;
    item.failedCount = failed;
    item.finishedAt = new Date().toISOString();
    store.write(owner, 'schedule', item, id);
  }

  const timer = setInterval(async () => {
    if (ticking) return;
    ticking = true;
    try {
      const now = Date.now();
      const all = store.items(null, 'schedule');
      for (const item of all) {
        if (item.status === 'scheduled' && item.sendAt && Date.parse(item.sendAt) <= now) {
          await runScheduledItem(item);
        }
      }
    } catch (err) {
      console.error('Schedule runner error:', err.message);
    } finally {
      ticking = false;
    }
  }, 30000);
  if (typeof timer.unref === 'function') timer.unref();

  router.get('/api/schedules', requireAuth, (req, res) => {
    const data = store.items(req.user.id, 'schedule')
      .map(({ html, recipients, ...rest }) => ({ ...rest, recipientCount: Array.isArray(recipients) ? recipients.length : 0 }))
      .sort((a, b) => String(a.sendAt || '').localeCompare(String(b.sendAt || '')));
    res.json({ success: true, data });
  });

  router.post('/api/schedules', requireAuth, (req, res) => {
    const subject = String(req.body?.subject || '').trim().slice(0, 180);
    const html = String(req.body?.html || '');
    const sendAtRaw = String(req.body?.sendAt || '');
    const sendAtMs = Date.parse(sendAtRaw);
    const recipients = Array.isArray(req.body?.recipients)
      ? req.body.recipients.filter(r => r && typeof r.email === 'string').slice(0, 5000)
      : [];

    if (!subject || !html) return res.status(400).json({ success: false, error: 'Subject and email content are required.' });
    if (!recipients.length) return res.status(400).json({ success: false, error: 'Select at least one recipient.' });
    if (!Number.isFinite(sendAtMs) || sendAtMs < Date.now() - 60000) {
      return res.status(400).json({ success: false, error: 'Choose a valid future date and time.' });
    }

    const id = 'sch_' + crypto.randomBytes(6).toString('hex');
    const record = {
      id,
      owner: req.user.id,
      subject,
      html,
      recipients: recipients.map(r => ({ id: r.id || '', name: r.name || '', email: r.email, college: r.college || '', phone: r.phone || '', group: r.group || '' })),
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

  router.delete('/api/schedules/:id', requireAuth, (req, res) => {
    if (!store.removeItem(req.user.id, 'schedule', String(req.params.id || ''))) {
      return res.status(404).json({ success: false, error: 'Scheduled broadcast not found.' });
    }
    res.json({ success: true });
  });

  return router;
}

module.exports = { createScheduleRouter };
