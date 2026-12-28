const express = require('express');
const { logger } = require('../lib/logger');
const { ALLOWED_ORIGINS, resolvePublicBaseUrl } = require('../lib/config');
const { encrypt } = require('../lib/crypto');
const { createOAuthHandoffId, hashOAuthHandoffId, completeOAuthHandoff } = require('../lib/oauthHandoff');
const { createOAuthState, verifyOAuthState } = require('../lib/gmailApi');
const {
  getMicrosoftCredentials,
  isOutlookOAuthConfigured,
  buildOutlookAuthUrl,
  exchangeOutlookCode,
  fetchOutlookUserEmail
} = require('../lib/outlookApi');
const { isAdminUser } = require('../middleware/auth');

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
  const { redirectUri } = getMicrosoftCredentials();
  if (redirectUri) return redirectUri;
  return `${resolvePublicBaseUrl(req)}/api/outlook/callback`;
}

const SAFE_RETURN_PAGES = new Set(['setting.html', 'broadcast.html', 'composer.html', 'dashboard.html', 'profile.html']);
const sanitizeReturnPage = (page) => SAFE_RETURN_PAGES.has(String(page || '').trim()) ? String(page).trim() : 'setting.html';

function createOutlookRouter(store, requireAuth) {
  const router = express.Router();

  router.get('/api/outlook/status', requireAuth, (req, res) => {
    const settings = store.read(req.user.id, 'settings') || {};
    const connected = Boolean(settings.outlookRefreshToken);
    res.json({
      success: true,
      configured: isOutlookOAuthConfigured(),
      connected,
      email: connected ? (settings.outlookEmail || '') : '',
      connectedAt: connected ? (settings.outlookConnectedAt || '') : ''
    });
  });

  router.get('/api/outlook/connect', requireAuth, (req, res) => {
    if (!isOutlookOAuthConfigured()) {
      return res.status(503).json({
        success: false,
        error: isAdminUser(req)
          ? 'Microsoft OAuth is not configured on the server yet (missing MICROSOFT_CLIENT_ID / MICROSOFT_CLIENT_SECRET).'
          : '1-click Outlook connection is temporarily unavailable. Please contact your administrator.'
      });
    }
    const returnOrigin = resolveReturnOrigin(req, String(req.query.returnOrigin || ''));
    const returnPage = sanitizeReturnPage(req.query.returnPage);
    const redirectUri = resolveCallbackUri(req);
    const state = createOAuthState({ userId: req.user.id, returnOrigin, returnPage });
    const url = buildOutlookAuthUrl(redirectUri, state);
    res.json({ success: true, url });
  });

  router.get('/api/outlook/callback', async (req, res) => {
    res.set({ 'Cache-Control': 'no-store', 'Pragma': 'no-cache', 'Referrer-Policy': 'no-referrer' });
    const verified = verifyOAuthState(String(req.query.state || ''));
    const fallbackOrigin = ALLOWED_ORIGINS[0] || resolvePublicBaseUrl(req);
    const targetOrigin = verified?.returnOrigin
      ? resolveReturnOrigin(req, verified.returnOrigin)
      : fallbackOrigin;
    const targetPage = sanitizeReturnPage(verified?.returnPage);

    const redirectError = (reason) =>
      res.redirect(`${targetOrigin}/${targetPage}?outlook=error&reason=${encodeURIComponent(reason)}`);

    if (req.query.error) {
      return redirectError(String(req.query.error_description || req.query.error));
    }
    if (!verified) {
      return redirectError('Session expired. Please click Connect Outlook again.');
    }
    const code = String(req.query.code || '');
    if (!code) {
      return redirectError('Missing authorization code from Microsoft.');
    }

    try {
      const redirectUri = resolveCallbackUri(req);
      const tokens = await exchangeOutlookCode({ code, redirectUri });
      const email = await fetchOutlookUserEmail(tokens.accessToken);

      const current = store.read(verified.userId, 'settings') || {};
      const refreshToSave = tokens.refreshToken
        ? encrypt(tokens.refreshToken)
        : current.outlookRefreshToken;

      if (!refreshToSave) {
        return redirectError('Microsoft did not return a refresh token. Please reconnect and allow offline access.');
      }

      const handoffId = createOAuthHandoffId();
      store.createOAuthHandoff(hashOAuthHandoffId(handoffId), verified.userId, 'outlook', {
        outlookEmail: email,
        outlookAccessToken: encrypt(tokens.accessToken),
        outlookRefreshToken: refreshToSave,
        outlookTokenExpiry: tokens.expiresAt,
        outlookConnectedAt: new Date().toISOString(),
        fromEmail: current.fromEmail || email,
        sendMethod: 'outlook-oauth'
      });

      return res.redirect(`${targetOrigin}/${targetPage}#oauth=handoff&provider=outlook&handoff=${encodeURIComponent(handoffId)}`);
    } catch (err) {
      logger.error('outlook_oauth_callback_failed', { error_name: err?.name || 'Error', error_code: err?.code });
      return redirectError(err.message || 'Could not connect Outlook.');
    }
  });

  router.post('/api/outlook/complete', requireAuth, (req, res) => {
    try {
      const patch = completeOAuthHandoff(store, 'outlook', req.user.id, String(req.body?.handoff || ''));
      if (!patch) return res.status(410).json({ success: false, error: 'This connection link has expired or was already used. Please connect Outlook again.' });
      return res.json({ success: true, email: patch.outlookEmail || '' });
    } catch (err) {
      logger.error('outlook_oauth_completion_failed', { error_name: err?.name || 'Error', error_code: err?.code });
      return res.status(500).json({ success: false, error: 'Could not complete Outlook connection.' });
    }
  });

  router.post('/api/outlook/disconnect', requireAuth, (req, res) => {
    try {
      const current = store.read(req.user.id, 'settings') || {};
      const updated = { ...current };
      delete updated.outlookEmail;
      delete updated.outlookAccessToken;
      delete updated.outlookRefreshToken;
      delete updated.outlookTokenExpiry;
      delete updated.outlookConnectedAt;
      if (updated.sendMethod === 'outlook-oauth') {
        updated.sendMethod = updated.gmailRefreshToken ? 'gmail-oauth' : undefined;
        if (!updated.sendMethod) delete updated.sendMethod;
      }
      store.write(req.user.id, 'settings', updated);
      res.json({ success: true });
    } catch (err) {
      logger.error('outlook_disconnect_failed', { error_name: err?.name || 'Error', error_code: err?.code });
      res.status(500).json({ success: false, error: 'Could not disconnect Outlook.' });
    }
  });

  return router;
}

module.exports = { createOutlookRouter };
