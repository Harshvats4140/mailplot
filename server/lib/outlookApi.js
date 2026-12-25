const OUTLOOK_SCOPE = 'offline_access User.Read Mail.Send';

function getMicrosoftCredentials() {
  return {
    clientId: String(process.env.MICROSOFT_CLIENT_ID || '').trim(),
    clientSecret: String(process.env.MICROSOFT_CLIENT_SECRET || '').trim(),
    tenantId: String(process.env.MICROSOFT_TENANT_ID || 'common').trim() || 'common',
    redirectUri: String(process.env.MICROSOFT_REDIRECT_URI || '').trim()
  };
}

function isOutlookOAuthConfigured() {
  const { clientId, clientSecret } = getMicrosoftCredentials();
  return Boolean(clientId && clientSecret);
}

function buildOutlookAuthUrl(redirectUri, state) {
  const { clientId, tenantId } = getMicrosoftCredentials();
  if (!clientId) throw new Error('MICROSOFT_CLIENT_ID is not configured.');
  const params = new URLSearchParams({
    client_id: clientId,
    response_type: 'code',
    redirect_uri: redirectUri,
    response_mode: 'query',
    scope: OUTLOOK_SCOPE,
    prompt: 'select_account',
    state
  });
  return `https://login.microsoftonline.com/${encodeURIComponent(tenantId)}/oauth2/v2.0/authorize?${params.toString()}`;
}

async function exchangeOutlookCode({ code, redirectUri }) {
  const { clientId, clientSecret, tenantId } = getMicrosoftCredentials();
  const res = await fetch(`https://login.microsoftonline.com/${encodeURIComponent(tenantId)}/oauth2/v2.0/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      code,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
      scope: OUTLOOK_SCOPE
    })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    throw new Error(data.error_description || data.error || `Microsoft token exchange failed (${res.status}).`);
  }
  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token || '',
    expiresAt: Date.now() + (Number(data.expires_in) || 3500) * 1000
  };
}

async function refreshOutlookToken(refreshToken) {
  const { clientId, clientSecret, tenantId } = getMicrosoftCredentials();
  if (!clientId || !clientSecret) {
    throw new Error('Microsoft OAuth is not configured on the server.');
  }
  const res = await fetch(`https://login.microsoftonline.com/${encodeURIComponent(tenantId)}/oauth2/v2.0/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: 'refresh_token',
      scope: OUTLOOK_SCOPE
    })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    const code = data.error || '';
    if (code === 'invalid_grant') {
      throw new Error('Outlook authorization expired or was revoked. Open Settings and click Connect Outlook again.');
    }
    throw new Error(data.error_description || code || `Microsoft token refresh failed (${res.status}).`);
  }
  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token || '',
    expiresAt: Date.now() + (Number(data.expires_in) || 3500) * 1000
  };
}

async function fetchOutlookUserEmail(accessToken) {
  const res = await fetch('https://graph.microsoft.com/v1.0/me?$select=mail,userPrincipalName,displayName', {
    headers: { Authorization: `Bearer ${accessToken}` }
  });
  if (!res.ok) throw new Error('Unable to read Microsoft account email.');
  const data = await res.json();
  const email = String(data?.mail || data?.userPrincipalName || '').trim().toLowerCase();
  if (!email) throw new Error('Microsoft account email missing.');
  return email;
}

function buildOutlookMailPayload({ to, subject, html, unsubscribeUrl }) {
  const message = {
    subject: String(subject || '').replace(/[\r\n]+/g, ' ').trim(),
    body: {
      contentType: 'HTML',
      content: String(html || '')
    },
    toRecipients: [{ emailAddress: { address: String(to || '').trim() } }]
  };
  if (unsubscribeUrl) {
    // Microsoft Graph requires custom internetMessageHeaders to begin with X- / x-
    message.internetMessageHeaders = [
      { name: 'X-List-Unsubscribe', value: `<${unsubscribeUrl}>` }
    ];
  }
  return { message, saveToSentItems: true };
}

async function postOutlookSend(accessToken, payload) {
  const res = await fetch('https://graph.microsoft.com/v1.0/me/sendMail', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(payload)
  });
  const data = res.status === 202 ? {} : await res.json().catch(() => ({}));
  return { ok: res.ok || res.status === 202, status: res.status, data };
}

async function sendOutlookApi({
  accessToken,
  refreshToken,
  expiresAt,
  onTokenRefresh,
  to,
  subject,
  html,
  unsubscribeUrl
}) {
  if (!refreshToken && !accessToken) {
    throw new Error('Outlook is not connected. Open Settings and click Connect Outlook.');
  }
  let activeToken = accessToken || '';
  const isExpired = !activeToken || !expiresAt || Date.now() >= Number(expiresAt) - 60000;

  if (isExpired && refreshToken) {
    const refreshed = await refreshOutlookToken(refreshToken);
    activeToken = refreshed.accessToken;
    if (typeof onTokenRefresh === 'function') await onTokenRefresh(refreshed);
  }

  const payload = buildOutlookMailPayload({ to, subject, html, unsubscribeUrl });
  let result = await postOutlookSend(activeToken, payload);

  if (!result.ok && result.status === 401 && refreshToken) {
    const refreshed = await refreshOutlookToken(refreshToken);
    activeToken = refreshed.accessToken;
    if (typeof onTokenRefresh === 'function') await onTokenRefresh(refreshed);
    result = await postOutlookSend(activeToken, payload);
  }

  if (!result.ok) {
    const msg = result.data?.error?.message || `Outlook Graph API error (${result.status}).`;
    throw new Error(msg);
  }
  return { id: 'outlook-graph-api' };
}

module.exports = {
  OUTLOOK_SCOPE,
  getMicrosoftCredentials,
  isOutlookOAuthConfigured,
  buildOutlookAuthUrl,
  exchangeOutlookCode,
  refreshOutlookToken,
  fetchOutlookUserEmail,
  buildOutlookMailPayload,
  sendOutlookApi
};
