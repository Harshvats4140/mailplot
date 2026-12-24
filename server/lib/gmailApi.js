const crypto = require('node:crypto');
const { PREFERENCE_SECRET, SUPABASE_SERVICE_ROLE_KEY } = require('./config');

const GMAIL_SCOPE = [
  'https://www.googleapis.com/auth/gmail.send',
  'https://www.googleapis.com/auth/userinfo.email'
].join(' ');

const OAUTH_STATE_TTL_MS = 10 * 60 * 1000;

function getStateSecret() {
  const raw = PREFERENCE_SECRET || SUPABASE_SERVICE_ROLE_KEY || '';
  if (!raw) throw new Error('Server secret not configured for OAuth state.');
  return crypto.createHash('sha256').update(`gmail-oauth-state:${raw}`).digest();
}

function getGoogleCredentials() {
  return {
    clientId: String(process.env.GOOGLE_CLIENT_ID || '').trim(),
    clientSecret: String(process.env.GOOGLE_CLIENT_SECRET || '').trim(),
    redirectUri: String(process.env.GOOGLE_REDIRECT_URI || '').trim()
  };
}

function isGmailOAuthConfigured() {
  const { clientId, clientSecret } = getGoogleCredentials();
  return Boolean(clientId && clientSecret);
}

function toBase64Url(input) {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(String(input), 'utf8');
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(str) {
  const padded = String(str || '').replace(/-/g, '+').replace(/_/g, '/');
  return Buffer.from(padded + '='.repeat((4 - (padded.length % 4)) % 4), 'base64');
}

function createOAuthState({ userId, returnOrigin, returnPage = 'setting.html' }) {
  if (!userId) throw new Error('Missing userId for OAuth state.');
  const safePage = ['setting.html', 'broadcast.html'].includes(returnPage) ? returnPage : 'setting.html';
  const payload = toBase64Url(JSON.stringify({
    u: String(userId),
    o: String(returnOrigin || ''),
    p: safePage,
    e: Date.now() + OAUTH_STATE_TTL_MS,
    n: crypto.randomBytes(8).toString('hex')
  }));
  const sig = toBase64Url(crypto.createHmac('sha256', getStateSecret()).update(payload).digest());
  return `${payload}.${sig}`;
}

function verifyOAuthState(state) {
  if (typeof state !== 'string' || !state.includes('.')) return null;
  const [payload, sig] = state.split('.');
  if (!payload || !sig) return null;
  try {
    const expected = toBase64Url(crypto.createHmac('sha256', getStateSecret()).update(payload).digest());
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const data = JSON.parse(fromBase64Url(payload).toString('utf8'));
    if (!data?.u || !data?.e || Date.now() > Number(data.e)) return null;
    const safePage = ['setting.html', 'broadcast.html'].includes(data.p) ? data.p : 'setting.html';
    return { userId: String(data.u), returnOrigin: String(data.o || ''), returnPage: safePage };
  } catch {
    return null;
  }
}

function buildGmailAuthUrl(redirectUri, state) {
  const { clientId } = getGoogleCredentials();
  if (!clientId) throw new Error('GOOGLE_CLIENT_ID is not configured.');
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: GMAIL_SCOPE,
    access_type: 'offline',
    prompt: 'consent',
    include_granted_scopes: 'true',
    state
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

async function exchangeCodeForTokens({ code, redirectUri }) {
  const { clientId, clientSecret } = getGoogleCredentials();
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code'
    })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    throw new Error(data.error_description || data.error || `Google token exchange failed (${res.status}).`);
  }
  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token || '',
    expiresAt: Date.now() + (Number(data.expires_in) || 3500) * 1000
  };
}

async function refreshAccessToken(refreshToken) {
  const { clientId, clientSecret } = getGoogleCredentials();
  if (!clientId || !clientSecret) {
    throw new Error('Google OAuth is not configured on the server.');
  }
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      refresh_token: refreshToken,
      client_id: clientId,
      client_secret: clientSecret,
      grant_type: 'refresh_token'
    })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    const code = data.error || '';
    if (code === 'invalid_grant') {
      throw new Error('Gmail authorization expired or was revoked. Open Settings and click Connect Gmail again.');
    }
    throw new Error(data.error_description || code || `Google token refresh failed (${res.status}).`);
  }
  return {
    accessToken: data.access_token,
    expiresAt: Date.now() + (Number(data.expires_in) || 3500) * 1000
  };
}

async function fetchGoogleUserEmail(accessToken) {
  const res = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
    headers: { Authorization: `Bearer ${accessToken}` }
  });
  if (!res.ok) throw new Error('Unable to read Google account email.');
  const data = await res.json();
  if (!data?.email) throw new Error('Google account email missing.');
  return String(data.email).trim().toLowerCase();
}

async function revokeGoogleToken(token) {
  if (!token) return;
  try {
    await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(token)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' }
    });
  } catch { /* best-effort revoke */ }
}

function encodeMimeHeader(value) {
  const s = String(value || '').replace(/[\r\n]+/g, ' ').trim();
  if (!s) return '';
  if (/^[\x20-\x7E]*$/.test(s)) return s;
  return `=?UTF-8?B?${Buffer.from(s, 'utf8').toString('base64')}?=`;
}

function formatFromHeader(fromName, fromEmail) {
  const cleanEmail = String(fromEmail || '').replace(/[\r\n<>]+/g, '').trim();
  const cleanName = String(fromName || '').replace(/[\r\n"]+/g, ' ').trim();
  if (!cleanName) return cleanEmail;
  if (/^[\x20-\x7E]*$/.test(cleanName)) return `"${cleanName}" <${cleanEmail}>`;
  return `${encodeMimeHeader(cleanName)} <${cleanEmail}>`;
}

function buildRawMimeMessage({ fromName, fromEmail, to, subject, html, unsubscribeUrl }) {
  const cleanTo = String(to || '').replace(/[\r\n<>]+/g, '').trim();
  const htmlB64 = Buffer.from(String(html || ''), 'utf8').toString('base64').match(/.{1,76}/g)?.join('\r\n') || '';
  const headers = [
    `From: ${formatFromHeader(fromName, fromEmail)}`,
    `To: ${cleanTo}`,
    `Subject: ${encodeMimeHeader(subject)}`,
    'MIME-Version: 1.0',
    'Content-Type: text/html; charset="UTF-8"',
    'Content-Transfer-Encoding: base64'
  ];
  if (unsubscribeUrl) {
    headers.push(`List-Unsubscribe: <${unsubscribeUrl}>`);
    headers.push('List-Unsubscribe-Post: List-Unsubscribe=One-Click');
  }
  const message = `${headers.join('\r\n')}\r\n\r\n${htmlB64}`;
  return toBase64Url(message);
}

async function postGmailSend(accessToken, raw) {
  const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ raw })
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}

async function sendGmailApi({
  accessToken,
  refreshToken,
  expiresAt,
  onTokenRefresh,
  fromName,
  fromEmail,
  to,
  subject,
  html,
  unsubscribeUrl
}) {
  if (!refreshToken && !accessToken) {
    throw new Error('Gmail is not connected. Open Settings and click Connect Gmail.');
  }
  let activeToken = accessToken || '';
  const isExpired = !activeToken || !expiresAt || Date.now() >= Number(expiresAt) - 60000;

  if (isExpired && refreshToken) {
    const refreshed = await refreshAccessToken(refreshToken);
    activeToken = refreshed.accessToken;
    if (typeof onTokenRefresh === 'function') await onTokenRefresh(refreshed);
  }

  const raw = buildRawMimeMessage({ fromName, fromEmail, to, subject, html, unsubscribeUrl });
  let result = await postGmailSend(activeToken, raw);

  if (!result.ok && result.status === 401 && refreshToken) {
    const refreshed = await refreshAccessToken(refreshToken);
    activeToken = refreshed.accessToken;
    if (typeof onTokenRefresh === 'function') await onTokenRefresh(refreshed);
    result = await postGmailSend(activeToken, raw);
  }

  if (!result.ok) {
    const msg = result.data?.error?.message || `Gmail API error (${result.status}).`;
    throw new Error(msg);
  }
  return { id: result.data.id || 'gmail-api', threadId: result.data.threadId || '' };
}

module.exports = {
  GMAIL_SCOPE,
  getGoogleCredentials,
  isGmailOAuthConfigured,
  createOAuthState,
  verifyOAuthState,
  buildGmailAuthUrl,
  exchangeCodeForTokens,
  refreshAccessToken,
  fetchGoogleUserEmail,
  revokeGoogleToken,
  buildRawMimeMessage,
  sendGmailApi
};
