const express = require('express');
const { SUPABASE_URL } = require('../lib/config');
const { encrypt, decrypt } = require('../lib/crypto');
const { isAdminUser } = require('../middleware/auth');
const { validateSmtpHost, createVerifyTransporter, detectHttpApiProvider, formatSmtpError } = require('../lib/smtp');
const { serviceHeaders } = require('../middleware/auth');

const { isGmailOAuthConfigured } = require('../lib/gmailApi');
const { isOutlookOAuthConfigured } = require('../lib/outlookApi');
const { isZohoOAuthConfigured } = require('../lib/zohoApi');

function publicSettings(settings) {
  const {
    aiApiKey, aiProvider, aiModel, aiBaseUrl,
    gmailAccessToken, gmailRefreshToken, gmailTokenExpiry,
    outlookAccessToken, outlookRefreshToken, outlookTokenExpiry,
    zohoAccessToken, zohoRefreshToken, zohoTokenExpiry, zohoAccountId,
    ...rest
  } = settings;
  const gmailConnected = Boolean(gmailRefreshToken);
  const outlookConnected = Boolean(outlookRefreshToken);
  const zohoConnected = Boolean(zohoRefreshToken);
  return {
    ...rest,
    smtpPass: settings.smtpPass ? '••••••••' : '',
    gmailConnected,
    gmailConfigured: isGmailOAuthConfigured(),
    gmailEmail: gmailConnected ? (settings.gmailEmail || '') : '',
    gmailConnectedAt: gmailConnected ? (settings.gmailConnectedAt || '') : '',
    outlookConnected,
    outlookConfigured: isOutlookOAuthConfigured(),
    outlookEmail: outlookConnected ? (settings.outlookEmail || '') : '',
    outlookConnectedAt: outlookConnected ? (settings.outlookConnectedAt || '') : '',
    zohoConnected,
    zohoConfigured: isZohoOAuthConfigured(),
    zohoEmail: zohoConnected ? (settings.zohoEmail || '') : ''
  };
}

function createSettingsRouter(store, requireAuth, sendLimiter) {
  const router = express.Router();

  async function accountSettings(req) {
    const saved = store.read(req.user.id, 'settings');
    if (saved) return saved;
    const response = await fetch(
      `${SUPABASE_URL}/rest/v1/users?id=eq.${encodeURIComponent(req.user.id)}&select=custom`,
      { headers: serviceHeaders() }
    );
    if (!response.ok) throw new Error('Cannot load existing settings.');
    const [row] = await response.json();
    const settings = row?.custom?.settings || {};
    if (settings.smtpPass && !settings.smtpPass.startsWith('enc:') && !settings.smtpPass.startsWith('gcm:')) {
      settings.smtpPass = encrypt(settings.smtpPass);
    }
    store.write(req.user.id, 'settings', settings);
    return settings;
  }

  router.get('/api/settings', requireAuth, async (req, res) => {
    try {
      res.json({ success: true, settings: publicSettings(await accountSettings(req)) });
    } catch {
      res.status(503).json({ success: false, error: 'Unable to load account settings.' });
    }
  });

  router.post('/api/settings', requireAuth, async (req, res) => {
    try {
      const current = await accountSettings(req);
      const next = req.body.settings;
      if (!next || typeof next !== 'object' || Array.isArray(next)) {
        return res.status(400).json({ success: false, error: 'Invalid settings.' });
      }
      if (JSON.stringify(next).length > 500000) {
        return res.status(413).json({ success: false, error: 'Settings payload is too large.' });
      }
      const FORBIDDEN_KEYS = new Set([
        '__proto__', 'constructor', 'prototype',
        'aiApiKey', 'aiProvider', 'aiModel', 'aiBaseUrl',
        'gmailAccessToken', 'gmailRefreshToken', 'gmailTokenExpiry', 'gmailEmail', 'gmailConnectedAt',
        'outlookAccessToken', 'outlookRefreshToken', 'outlookTokenExpiry', 'outlookEmail', 'outlookConnectedAt',
        'zohoAccessToken', 'zohoRefreshToken', 'zohoTokenExpiry', 'zohoAccountId', 'zohoEmail', 'zohoConnectedAt'
      ]);
      const safeNext = {};
      for (const [k, v] of Object.entries(next)) {
        if (!FORBIDDEN_KEYS.has(k) && /^[a-zA-Z0-9_]{1,48}$/.test(k)) {
          safeNext[k] = v;
        }
      }
      const saved = { ...current, ...safeNext };
      // Never allow client POST /api/settings to tamper with server-managed OAuth tokens
      saved.gmailAccessToken = current.gmailAccessToken;
      saved.gmailRefreshToken = current.gmailRefreshToken;
      saved.gmailTokenExpiry = current.gmailTokenExpiry;
      saved.gmailEmail = current.gmailEmail;
      saved.gmailConnectedAt = current.gmailConnectedAt;
      saved.outlookAccessToken = current.outlookAccessToken;
      saved.outlookRefreshToken = current.outlookRefreshToken;
      saved.outlookTokenExpiry = current.outlookTokenExpiry;
      saved.outlookEmail = current.outlookEmail;
      saved.outlookConnectedAt = current.outlookConnectedAt;
      saved.zohoAccessToken = current.zohoAccessToken;
      saved.zohoRefreshToken = current.zohoRefreshToken;
      saved.zohoTokenExpiry = current.zohoTokenExpiry;
      saved.zohoAccountId = current.zohoAccountId;
      saved.zohoEmail = current.zohoEmail;
      saved.zohoConnectedAt = current.zohoConnectedAt;
      if (next.smtpPass === undefined || next.smtpPass === '••••••••') saved.smtpPass = current.smtpPass;
      else saved.smtpPass = encrypt(next.smtpPass);
      if (next.smtpPass && !saved.smtpPass) {
        return res.status(400).json({ success: false, error: 'Re-enter the SMTP password.' });
      }
      store.write(req.user.id, 'settings', saved);
      res.json({ success: true, settings: publicSettings(saved) });
    } catch {
      res.status(503).json({ success: false, error: 'Unable to save account settings.' });
    }
  });

  router.post('/api/settings/test', requireAuth, sendLimiter, async (req, res) => {
    let transporter = null;
    try {
      const savedSettings = await accountSettings(req);
      const { host, port, user, pass, secure } = req.body;
      let decryptedPass = pass;
      if (pass === '••••••••') decryptedPass = decrypt(savedSettings.smtpPass);

      if ((!host || !user || !decryptedPass) && savedSettings.gmailRefreshToken) {
        return res.json({
          success: true,
          mode: 'gmail-oauth',
          message: `Connected with Gmail (${savedSettings.gmailEmail || 'Gmail'}).`
        });
      }
      if ((!host || !user || !decryptedPass) && savedSettings.outlookRefreshToken) {
        return res.json({
          success: true,
          mode: 'outlook-oauth',
          message: `Connected with Outlook (${savedSettings.outlookEmail || 'Outlook'}).`
        });
      }
      if ((!host || !user || !decryptedPass) && savedSettings.zohoRefreshToken) {
        return res.json({
          success: true,
          mode: 'zoho-oauth',
          message: `Connected with Zoho Mail (${savedSettings.zohoEmail || 'Zoho'}).`
        });
      }

      if (!host || !user || !decryptedPass) {
        return res.status(400).json({ success: false, error: 'Missing SMTP credentials' });
      }
      const apiProvider = detectHttpApiProvider(decryptedPass);
      if (apiProvider) {
        return res.json({
          success: true,
          mode: 'https-api',
          provider: apiProvider,
          message: `Detected ${apiProvider} HTTPS API key (port 443 — bypasses SMTP port blocks).`
        });
      }
      await validateSmtpHost(host);

      transporter = createVerifyTransporter({ host, port, secure, user, pass: decryptedPass });
      await transporter.verify();
      res.json({ success: true });
    } catch (err) {
      console.error('SMTP test failed:', err.message);
      const isValidation = /SMTP host|Missing SMTP/.test(err.message);
      res.status(isValidation ? 400 : 500).json({ success: false, error: isValidation ? err.message : formatSmtpError(err, isAdminUser(req)) });
    } finally {
      if (transporter) {
        try { transporter.close(); } catch { /* ignore */ }
      }
    }
  });

  return router;
}

module.exports = { createSettingsRouter };
