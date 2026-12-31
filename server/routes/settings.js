const express = require('express');
const { logger } = require('../lib/logger');
const { randomUUID } = require('node:crypto');
const { SUPABASE_URL } = require('../lib/config');
const { encrypt, decrypt } = require('../lib/crypto');
const { isAdminUser, serviceHeaders } = require('../middleware/auth');
const { invalidateMemberCache } = require('../lib/cache');
const { validateSmtpHost, createVerifyTransporter, detectHttpApiProvider, formatSmtpError } = require('../lib/smtp');

const { isGmailOAuthConfigured } = require('../lib/gmailApi');
const { isOutlookOAuthConfigured } = require('../lib/outlookApi');
const { isZohoOAuthConfigured } = require('../lib/zohoApi');

function publicSettings(settings) {
  const {
    googleAppPasswords, supabaseKey, aiApiKey, aiProvider, aiModel, aiBaseUrl,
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
    googleAppPasswords: Array.isArray(googleAppPasswords)
      ? googleAppPasswords.map(({ id, label, email, secret }) => ({ id, label, email, active: Boolean(secret && secret === settings.smtpPass) }))
      : [],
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
        '__proto__', 'constructor', 'prototype', 'googleAppPasswords', 'supabaseKey',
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

  // Keep app passwords inside the account's encrypted settings. Clients select
  // an entry by ID and never need the original password for reuse.
  router.post('/api/settings/app-passwords', requireAuth, sendLimiter, async (req, res) => {
    try {
      const current = await accountSettings(req);
      const entries = Array.isArray(current.googleAppPasswords) ? [...current.googleAppPasswords] : [];
      const { action, id, label, email, value } = req.body || {};
      const saved = { ...current, googleAppPasswords: entries };
      if (action === 'add') {
        if (typeof label !== 'string' || !label.trim() || label.length > 80 ||
            typeof email !== 'string' || email.length > 254 || !/^[^\s@,;<>"']+@[^\s@,;<>"']+\.[^\s@,;<>"']+$/.test(email) ||
            typeof value !== 'string' || !/^[a-zA-Z0-9]{16}$/.test(value)) {
          return res.status(400).json({ success: false, error: 'Check the label, email and 16-character app password.' });
        }
        if (entries.length >= 50) return res.status(409).json({ success: false, error: 'Remove an unused app password first.' });
        const secret = encrypt(value);
        if (!secret) throw new Error('Encryption unavailable');
        entries.push({ id: randomUUID(), label: label.trim(), email, secret });
      } else if (action === 'apply' || action === 'remove') {
        const index = entries.findIndex(entry => entry.id === id);
        if (index < 0) return res.status(404).json({ success: false, error: 'App password not found.' });
        const entry = entries[index];
        if (action === 'remove') {
          entries.splice(index, 1);
          if (current.smtpPass === entry.secret) saved.smtpPass = '';
        } else {
          Object.assign(saved, {
            smtpHost: 'smtp.gmail.com', smtpPort: '587', smtpEncryption: 'tls',
            smtpUser: entry.email, smtpPass: entry.secret
          });
        }
      } else {
        return res.status(400).json({ success: false, error: 'Choose an app password action.' });
      }
      store.write(req.user.id, 'settings', saved);
      res.json({ success: true, settings: publicSettings(saved) });
    } catch {
      res.status(503).json({ success: false, error: 'Unable to update app passwords.' });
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
      logger.error('smtp_connection_test_failed', { error_name: err?.name || 'Error', error_code: err?.code });
      const isValidation = /SMTP host|Missing SMTP/.test(err.message);
      res.status(isValidation ? 400 : 500).json({ success: false, error: isValidation ? err.message : formatSmtpError(err, isAdminUser(req)) });
    } finally {
      if (transporter) {
        try { transporter.close(); } catch { /* ignore */ }
      }
    }
  });

  router.post('/api/workspace/erase-all', requireAuth, async (req, res) => {
    try {
      const confirm = String(req.body?.confirm || '').trim().toUpperCase();
      if (confirm !== 'ERASE') {
        return res.status(400).json({ success: false, error: 'Please type ERASE to confirm.' });
      }
      // 1. Delete local SQLite workspace items, contacts, and hide delivery logs (quota usage stays intact!)
      const localResult = store.eraseUserData(req.user);

      // 2. Delete Supabase legacy directory members owned by this user (best-effort)
      let legacyDeleted = 0;
      try {
        const myEmail = String(req.user.email || '').trim().toLowerCase();
        if (myEmail) {
          const response = await fetch(
            `${SUPABASE_URL}/rest/v1/users?custom->>created_by=eq.${encodeURIComponent(req.user.email)}`,
            {
              method: 'DELETE',
              headers: serviceHeaders({ Prefer: 'return=representation' })
            }
          );
          if (response.ok) {
            const rows = await response.json().catch(() => []);
            legacyDeleted = Array.isArray(rows) ? rows.length : 0;
          } else {
            // Fall back to soft-delete if FK or policy blocks hard delete
            await fetch(
              `${SUPABASE_URL}/rest/v1/users?custom->>created_by=eq.${encodeURIComponent(req.user.email)}`,
              {
                method: 'PATCH',
                headers: serviceHeaders({ 'Content-Type': 'application/json', Prefer: 'return=minimal' }),
                body: JSON.stringify({ is_deleted: true })
              }
            ).catch(() => {});
          }
        }
      } catch (err) {
        logger.warn('erase_legacy_members_failed', { error_name: err?.name || 'Error' });
      }

      await invalidateMemberCache(req.user.id);
      logger.info('workspace_erased_preserving_quota', {
        owner_id: req.user.id,
        workspace_items: localResult.workspaceItems,
        local_contacts: localResult.localContacts,
        legacy_deleted: legacyDeleted,
        events_cleared: localResult.eventsCleared
      });

      res.json({
        success: true,
        message: 'All your members, campaigns, and settings have been erased. Your previous sent email history and monthly quota limit are preserved.',
        erased: {
          ...localResult,
          legacyMembers: legacyDeleted
        }
      });
    } catch (error) {
      logger.error('workspace_erase_failed', { error_name: error?.name || 'Error' });
      res.status(500).json({ success: false, error: 'Could not erase all data right now. Please try again.' });
    }
  });

  return router;
}

module.exports = { createSettingsRouter };
