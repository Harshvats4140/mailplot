const ZOHO_SCOPE = 'ZohoMail.messages.CREATE,ZohoMail.accounts.READ';

function getZohoCredentials() {
  const region = String(process.env.ZOHO_REGION || 'in').trim().toLowerCase() === 'com' ? 'com' : 'in';
  return {
    clientId: String(process.env.ZOHO_CLIENT_ID || '').trim(),
    clientSecret: String(process.env.ZOHO_CLIENT_SECRET || '').trim(),
    region,
    accountsBase: `https://accounts.zoho.${region}`,
    mailBase: `https://mail.zoho.${region}`,
    redirectUri: String(process.env.ZOHO_REDIRECT_URI || '').trim()
  };
}

function isZohoOAuthConfigured() {
  const { clientId, clientSecret } = getZohoCredentials();
  return Boolean(clientId && clientSecret);
}

function buildZohoAuthUrl(redirectUri, state) {
  const { clientId, accountsBase } = getZohoCredentials();
  if (!clientId) throw new Error('ZOHO_CLIENT_ID is not configured.');
  const params = new URLSearchParams({
    client_id: clientId,
    response_type: 'code',
    redirect_uri: redirectUri,
    scope: ZOHO_SCOPE,
    access_type: 'offline',
    prompt: 'consent',
    state
  });
  return `${accountsBase}/oauth/v2/auth?${params.toString()}`;
}

async function exchangeZohoCode({ code, redirectUri }) {
  const { clientId, clientSecret, accountsBase } = getZohoCredentials();
  const res = await fetch(`${accountsBase}/oauth/v2/token`, {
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
    throw new Error(data.error || `Zoho token exchange failed (${res.status}).`);
  }
  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token || '',
    expiresAt: Date.now() + (Number(data.expires_in) || 3500) * 1000
  };
}

async function refreshZohoToken(refreshToken) {
  const { clientId, clientSecret, accountsBase } = getZohoCredentials();
  const res = await fetch(`${accountsBase}/oauth/v2/token`, {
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
    throw new Error('Zoho authorization expired. Open Settings and reconnect Zoho Mail.');
  }
  return {
    accessToken: data.access_token,
    expiresAt: Date.now() + (Number(data.expires_in) || 3500) * 1000
  };
}

async function fetchZohoAccountInfo(accessToken) {
  const { mailBase } = getZohoCredentials();
  const res = await fetch(`${mailBase}/api/accounts`, {
    headers: { Authorization: `Zoho-oauthtoken ${accessToken}` }
  });
  const data = await res.json().catch(() => ({}));
  const acct = Array.isArray(data?.data) ? data.data[0] : null;
  if (!res.ok || !acct?.accountId) {
    throw new Error('Unable to read Zoho Mail account details.');
  }
  return {
    accountId: String(acct.accountId),
    email: String(acct.primaryEmailAddress || acct.incomingUserName || '').trim().toLowerCase()
  };
}

async function sendZohoApi({
  accessToken,
  refreshToken,
  expiresAt,
  accountId,
  onTokenRefresh,
  fromEmail,
  to,
  subject,
  html
}) {
  if (!refreshToken && !accessToken) {
    throw new Error('Zoho Mail is not connected. Open Settings and click Connect Zoho.');
  }
  let activeToken = accessToken || '';
  if ((!activeToken || !expiresAt || Date.now() >= Number(expiresAt) - 60000) && refreshToken) {
    const refreshed = await refreshZohoToken(refreshToken);
    activeToken = refreshed.accessToken;
    if (typeof onTokenRefresh === 'function') await onTokenRefresh(refreshed);
  }
  const { mailBase } = getZohoCredentials();
  let acctId = accountId;
  if (!acctId) {
    const info = await fetchZohoAccountInfo(activeToken);
    acctId = info.accountId;
  }

  const doSend = async (token) => {
    const res = await fetch(`${mailBase}/api/accounts/${encodeURIComponent(acctId)}/messages`, {
      method: 'POST',
      headers: {
        Authorization: `Zoho-oauthtoken ${token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        fromAddress: fromEmail,
        toAddress: to,
        subject: String(subject || '').replace(/[\r\n]+/g, ' ').trim(),
        content: String(html || ''),
        mailFormat: 'html'
      })
    });
    const body = await res.json().catch(() => ({}));
    return { ok: res.ok && (body?.status?.code === 200 || !body?.status?.code), status: res.status, body };
  };

  let result = await doSend(activeToken);
  if (!result.ok && result.status === 401 && refreshToken) {
    const refreshed = await refreshZohoToken(refreshToken);
    activeToken = refreshed.accessToken;
    if (typeof onTokenRefresh === 'function') await onTokenRefresh(refreshed);
    result = await doSend(activeToken);
  }
  if (!result.ok) {
    throw new Error(result.body?.data?.moreInfo || result.body?.status?.description || `Zoho API error (${result.status}).`);
  }
  return { id: String(result.body?.data?.messageId || 'zoho-api') };
}

module.exports = {
  ZOHO_SCOPE,
  getZohoCredentials,
  isZohoOAuthConfigured,
  buildZohoAuthUrl,
  exchangeZohoCode,
  refreshZohoToken,
  fetchZohoAccountInfo,
  sendZohoApi
};
