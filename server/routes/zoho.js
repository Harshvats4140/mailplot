const express = require('express');
const { logger } = require('../lib/logger');
const { ALLOWED_ORIGINS, resolvePublicBaseUrl } = require('../lib/config');
const { encrypt } = require('../lib/crypto');
const { createOAuthHandoffId, hashOAuthHandoffId, completeOAuthHandoff } = require('../lib/oauthHandoff');
const { createOAuthState, verifyOAuthState } = require('../lib/gmailApi');
const {
  getZohoCredentials,
  isZohoOAuthConfigured,
  buildZohoAuthUrl,
  exchangeZohoCode,
  fetchZohoAccountInfo
} = require('../lib/zohoApi');
const { isAdminUser } = require('../middleware/auth');

function resolveReturnOrigin(req, candidate = '') {
  const host = req.get('host');
  const proto = req.headers['x-forwarded-proto']
    ? String(req.headers['x-forwarded-proto']).split(',')[0].trim()
    : (req.protocol || 'http');
  const selfOrigin = host ? `${proto}://${host}` : '';
  const origins = [req.headers.origin, candidate, ...ALLOWED_ORIGINS, selfOrigin, resolvePublicBaseUrl(req)].filter(Boolean);
  for (const raw of origins) {
    try {
      const origin = new URL(raw).origin;
      if (origin === selfOrigin || ALLOWED_ORIGINS.includes(origin)) return origin;
    } catch { /* skip */ }
  }
  return ALLOWED_ORIGINS[0] || resolvePublicBaseUrl(req);
}

function resolveCallbackUri(req) {
  const { redirectUri } = getZohoCredentials();
  return redirectUri || `${resolvePublicBaseUrl(req)}/api/zoho/callback`;
}

const SAFE_RETURN_PAGES = new Set(['setting.html', 'broadcast.html', 'composer.html', 'dashboard.html', 'profile.html']);
const sanitizeReturnPage = (page) => SAFE_RETURN_PAGES.has(String(page || '').trim()) ? String(page).trim() : 'setting.html';

function createZohoRouter(store, requireAuth) {
  const router = express.Router();

  router.get('/api/zoho/status', requireAuth, (req, res) => {
    const settings = store.read(req.user.id, 'settings') || {};
    const connected = Boolean(settings.zohoRefreshToken);
    res.json({
      success: true,
      configured: isZohoOAuthConfigured(),
      connected,
      email: connected ? (settings.zohoEmail || '') : ''
    });
  });

  router.get('/api/zoho/connect', requireAuth, (req, res) => {
    if (!isZohoOAuthConfigured()) {
      return res.status(503).json({
        success: false,
        error: isAdminUser(req)
          ? 'Zoho OAuth is not configured on the server yet (missing ZOHO_CLIENT_ID / ZOHO_CLIENT_SECRET).'
          : '1-click Zoho connection is temporarily unavailable. Please contact your administrator.'
      });
    }
    const returnOrigin = resolveReturnOrigin(req, String(req.query.returnOrigin || ''));
    const returnPage = sanitizeReturnPage(req.query.returnPage);
    const state = createOAuthState({ userId: req.user.id, returnOrigin, returnPage });
    res.json({ success: true, url: buildZohoAuthUrl(resolveCallbackUri(req), state) });
  });

  router.get('/api/zoho/callback', async (req, res) => {
    res.set({ 'Cache-Control': 'no-store', 'Pragma': 'no-cache', 'Referrer-Policy': 'no-referrer' });
    const verified = verifyOAuthState(String(req.query.state || ''));
    const fallbackOrigin = ALLOWED_ORIGINS[0] || resolvePublicBaseUrl(req);
    const targetOrigin = verified?.returnOrigin ? resolveReturnOrigin(req, verified.returnOrigin) : fallbackOrigin;
    const targetPage = sanitizeReturnPage(verified?.returnPage);
    const redirectError = (reason) =>
      res.redirect(`${targetOrigin}/${targetPage}?zoho=error&reason=${encodeURIComponent(reason)}`);

    if (req.query.error) return redirectError(String(req.query.error));
    if (!verified) return redirectError('Session expired. Please click Connect Zoho again.');
    const code = String(req.query.code || '');
    if (!code) return redirectError('Missing authorization code from Zoho.');

    try {
      const tokens = await exchangeZohoCode({ code, redirectUri: resolveCallbackUri(req) });
      const info = await fetchZohoAccountInfo(tokens.accessToken);
      const current = store.read(verified.userId, 'settings') || {};
      const refreshToSave = tokens.refreshToken ? encrypt(tokens.refreshToken) : current.zohoRefreshToken;
      if (!refreshToSave) return redirectError('Zoho did not return a refresh token. Reconnect and approve access.');

      const handoffId = createOAuthHandoffId();
      store.createOAuthHandoff(hashOAuthHandoffId(handoffId), verified.userId, 'zoho', {
        zohoEmail: info.email,
        zohoAccountId: info.accountId,
        zohoAccessToken: encrypt(tokens.accessToken),
        zohoRefreshToken: refreshToSave,
        zohoTokenExpiry: tokens.expiresAt,
        zohoConnectedAt: new Date().toISOString(),
        fromEmail: current.fromEmail || info.email,
        sendMethod: 'zoho-oauth'
      });

      return res.redirect(`${targetOrigin}/${targetPage}#oauth=handoff&provider=zoho&handoff=${encodeURIComponent(handoffId)}`);
    } catch (err) {
      logger.error('zoho_oauth_callback_failed', { error_name: err?.name || 'Error', error_code: err?.code });
      return redirectError(err.message || 'Could not connect Zoho Mail.');
    }
  });

  router.post('/api/zoho/complete', requireAuth, (req, res) => {
    try {
      const patch = completeOAuthHandoff(store, 'zoho', req.user.id, String(req.body?.handoff || ''));
      if (!patch) return res.status(410).json({ success: false, error: 'This connection link has expired or was already used. Please connect Zoho again.' });
      return res.json({ success: true, email: patch.zohoEmail || '' });
    } catch (err) {
      logger.error('zoho_oauth_completion_failed', { error_name: err?.name || 'Error', error_code: err?.code });
      return res.status(500).json({ success: false, error: 'Could not complete Zoho connection.' });
    }
  });

  router.post('/api/zoho/disconnect', requireAuth, (req, res) => {
    try {
      const current = store.read(req.user.id, 'settings') || {};
      const updated = { ...current };
      delete updated.zohoEmail;
      delete updated.zohoAccountId;
      delete updated.zohoAccessToken;
      delete updated.zohoRefreshToken;
      delete updated.zohoTokenExpiry;
      delete updated.zohoConnectedAt;
      if (updated.sendMethod === 'zoho-oauth') {
        updated.sendMethod = updated.gmailRefreshToken ? 'gmail-oauth' : (updated.outlookRefreshToken ? 'outlook-oauth' : undefined);
        if (!updated.sendMethod) delete updated.sendMethod;
      }
      store.write(req.user.id, 'settings', updated);
      res.json({ success: true });
    } catch {
      res.status(500).json({ success: false, error: 'Could not disconnect Zoho Mail.' });
    }
  });

  return router;
}

module.exports = { createZohoRouter };
