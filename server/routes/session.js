const express = require('express');
const { NODE_ENV } = require('../lib/config');
const { authenticateUser, cookieValue, SESSION_COOKIE_NAME } = require('../middleware/auth');

function tokenExpiry(token) {
  try {
    const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8'));
    return Number.isSafeInteger(payload.exp) ? payload.exp : 0;
  } catch {
    return 0;
  }
}

function cookieHeader(token, maxAgeSeconds) {
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAgeSeconds}`
  ];
  if (NODE_ENV === 'production') parts.push('Secure');
  return parts.join('; ');
}

function createSessionRouter(sessionLimiter = (_req, _res, next) => next()) {
  const router = express.Router();

  router.get('/api/session', sessionLimiter, async (req, res, next) => {
    if (!cookieValue(req)) return res.status(401).json({ success: false, error: 'No API session cookie is present.' });
    try {
      const user = await authenticateUser(req);
      if (!user?.id) return res.status(401).json({ success: false, error: 'The API session is invalid or expired.' });
      return res.status(200).json({ success: true });
    } catch (error) {
      return next(error);
    }
  });

  router.post('/api/session', sessionLimiter, async (req, res, next) => {
    const authHeader = req.headers.authorization || '';
    const match = typeof authHeader === 'string' && authHeader.match(/^Bearer\s+([^\s]+)$/i);
    if (!match) return res.status(401).json({ success: false, error: 'A valid bearer session is required.' });
    const token = match[1];
    let user;
    try { user = await authenticateUser({ headers: { authorization: `Bearer ${token}` } }); }
    catch (error) { return next(error); }
    if (!user?.id) return res.status(401).json({ success: false, error: 'The session is invalid or expired.' });
    const remainingSeconds = tokenExpiry(token) - Math.floor(Date.now() / 1000);
    if (remainingSeconds <= 0) return res.status(401).json({ success: false, error: 'The session is expired.' });
    const maxAge = Math.min(remainingSeconds, 60 * 60 * 24);
    res.setHeader('Set-Cookie', cookieHeader(token, maxAge));
    return res.status(200).json({ success: true });
  });

  router.delete('/api/session', (req, res) => {
    res.setHeader('Set-Cookie', cookieHeader('', 0));
    return res.status(200).json({ success: true });
  });

  return router;
}

module.exports = { createSessionRouter, tokenExpiry, cookieHeader };
