const express = require('express');
const { logger } = require('../lib/logger');
const { ALLOWED_ORIGINS, resolvePublicBaseUrl } = require('../lib/config');
const { encrypt, decrypt } = require('../lib/crypto');
const { createOAuthHandoffId, hashOAuthHandoffId, completeOAuthHandoff } = require('../lib/oauthHandoff');
const { isAdminUser } = require('../middleware/auth');
const {
  getGoogleCredentials,
  isGmailOAuthConfigured,
  createOAuthState,
  verifyOAuthState,
  buildGmailAuthUrl,
  exchangeCodeForTokens,
  fetchGoogleUserEmail,
  revokeGoogleToken
} = require('../lib/gmailApi');

function resolveReturnOrigin(req, candidate = '') {
  const host = req.get('host');
  const proto = req.headers['x-forwarded-proto']
    ? String(req.headers['x-forwarded-proto']).split(',')[0].trim()
    : (req.protocol || 'http');
  const selfOrigin = host ? `${proto}://${host}` : '';
  const origins = [
    req.headers.origin,
    candidate,
    ...ALLOWED_ORIGINS,
    selfOrigin,
    resolvePublicBaseUrl(req)
  ].filter(Boolean);

  for (const raw of origins) {
    try {
      const origin = new URL(raw).origin;
      if (origin === selfOrigin || ALLOWED_ORIGINS.includes(origin)) return origin;
    } catch { /* skip invalid */ }
  }
  return ALLOWED_ORIGINS[0] || resolvePublicBaseUrl(req);
}

function resolveCallbackUri(req) {
  const { redirectUri } = getGoogleCredentials();
  if (redirectUri) return redirectUri;
  return `${resolvePublicBaseUrl(req)}/api/gmail/callback`;
}

const SAFE_RETURN_PAGES = new Set(['setting.html', 'broadcast.html', 'composer.html', 'dashboard.html', 'profile.html']);
const sanitizeReturnPage = (page) => SAFE_RETURN_PAGES.has(String(page || '').trim()) ? String(page).trim() : 'setting.html';

function createGmailRouter(store, requireAuth) {
  const router = express.Router();

  router.get('/api/gmail/status', requireAuth, (req, res) => {
    const settings = store.read(req.user.id, 'settings') || {};
    const connected = Boolean(settings.gmailRefreshToken);
    res.json({
      success: true,
      configured: isGmailOAuthConfigured(),
      connected,
      email: connected ? (settings.gmailEmail || '') : '',
      connectedAt: connected ? (settings.gmailConnectedAt || '') : ''
    });
  });

  router.get('/api/gmail/connect', requireAuth, (req, res) => {
    if (!isGmailOAuthConfigured()) {
      return res.status(503).json({
        success: false,
        error: isAdminUser(req)
          ? 'Google OAuth is not configured on the server yet (missing GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET).'
          : '1-click Gmail connection is temporarily unavailable. Please contact your administrator.'
      });
    }
    const returnOrigin = resolveReturnOrigin(req, String(req.query.returnOrigin || ''));
    const returnPage = sanitizeReturnPage(req.query.returnPage);
    const redirectUri = resolveCallbackUri(req);
    const state = createOAuthState({ userId: req.user.id, returnOrigin, returnPage });
    const url = buildGmailAuthUrl(redirectUri, state);
    res.json({ success: true, url });
  });

  router.get('/api/gmail/callback', async (req, res) => {
    res.set({ 'Cache-Control': 'no-store', 'Pragma': 'no-cache', 'Referrer-Policy': 'no-referrer' });
    const verified = verifyOAuthState(String(req.query.state || ''));
    const fallbackOrigin = ALLOWED_ORIGINS[0] || resolvePublicBaseUrl(req);
    const targetOrigin = verified?.returnOrigin
      ? resolveReturnOrigin(req, verified.returnOrigin)
      : fallbackOrigin;

    const targetPage = sanitizeReturnPage(verified?.returnPage);
    const redirectError = (reason) =>
      res.redirect(`${targetOrigin}/${targetPage}?gmail=error&reason=${encodeURIComponent(reason)}`);

    if (req.query.error) {
      return redirectError(String(req.query.error));
    }
    if (!verified) {
      return redirectError('Session expired. Please click Connect Gmail again.');
    }
    const code = String(req.query.code || '');
    if (!code) {
      return redirectError('Missing authorization code from Google.');
    }

    try {
      const redirectUri = resolveCallbackUri(req);
      const tokens = await exchangeCodeForTokens({ code, redirectUri });
      const email = await fetchGoogleUserEmail(tokens.accessToken);

      const current = store.read(verified.userId, 'settings') || {};
      const refreshToSave = tokens.refreshToken
        ? encrypt(tokens.refreshToken)
        : current.gmailRefreshToken;

      if (!refreshToSave) {
        return redirectError('Google did not return a refresh token. Please remove access in your Google Account and reconnect.');
      }

      const handoffId = createOAuthHandoffId();
      store.createOAuthHandoff(hashOAuthHandoffId(handoffId), verified.userId, 'gmail', {
        gmailEmail: email,
        gmailAccessToken: encrypt(tokens.accessToken),
        gmailRefreshToken: refreshToSave,
        gmailTokenExpiry: tokens.expiresAt,
        gmailConnectedAt: new Date().toISOString(),
        fromEmail: current.fromEmail || email,
        sendMethod: 'gmail-oauth'
      });

      return res.redirect(`${targetOrigin}/${targetPage}#oauth=handoff&provider=gmail&handoff=${encodeURIComponent(handoffId)}`);
    } catch (err) {
      logger.error('gmail_oauth_callback_failed', { error_name: err?.name || 'Error', error_code: err?.code });
      return redirectError(err.message || 'Could not connect Gmail.');
    }
  });

  router.post('/api/gmail/complete', requireAuth, (req, res) => {
    try {
      const patch = completeOAuthHandoff(store, 'gmail', req.user.id, String(req.body?.handoff || ''));
      if (!patch) return res.status(410).json({ success: false, error: 'This connection link has expired or was already used. Please connect Gmail again.' });
      return res.json({ success: true, email: patch.gmailEmail || '' });
    } catch (err) {
      logger.error('gmail_oauth_completion_failed', { error_name: err?.name || 'Error', error_code: err?.code });
      return res.status(500).json({ success: false, error: 'Could not complete Gmail connection.' });
    }
  });

  router.post('/api/gmail/disconnect', requireAuth, async (req, res) => {
    try {
      const current = store.read(req.user.id, 'settings') || {};
      const refresh = decrypt(current.gmailRefreshToken);
      if (refresh) await revokeGoogleToken(refresh);

      const updated = { ...current };
      delete updated.gmailEmail;
      delete updated.gmailAccessToken;
      delete updated.gmailRefreshToken;
      delete updated.gmailTokenExpiry;
      delete updated.gmailConnectedAt;
      if (updated.sendMethod === 'gmail-oauth') delete updated.sendMethod;

      store.write(req.user.id, 'settings', updated);
      res.json({ success: true });
    } catch (err) {
      logger.error('gmail_disconnect_failed', { error_name: err?.name || 'Error', error_code: err?.code });
      res.status(500).json({ success: false, error: 'Could not disconnect Gmail.' });
    }
  });

  return router;
}

module.exports = { createGmailRouter };
