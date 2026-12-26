const https = require('https');
const crypto = require('crypto');
const dns = require('node:dns').promises;
const net = require('node:net');
const nodemailer = require('nodemailer');
const { DEFAULT_SMTP_HOSTS } = require('./config');

function boundedInteger(name, fallback, min, max) {
  const value = Number(process.env[name]);
  return Number.isSafeInteger(value) && value >= min && value <= max ? value : fallback;
}

const MAX_POOLED_TRANSPORTERS = boundedInteger('SMTP_POOL_MAX_TRANSPORTERS', 20, 1, 100);
const SMTP_POOL_MAX_CONNECTIONS = boundedInteger('SMTP_POOL_MAX_CONNECTIONS', 3, 1, 10);
const SMTP_POOL_MAX_MESSAGES = boundedInteger('SMTP_POOL_MAX_MESSAGES', 100, 1, 1000);
const transporterPool = new Map();

function isPrivateAddress(address) {
  const ipVersion = net.isIP(address);
  if (ipVersion === 4) {
    const [a, b] = address.split('.').map(Number);
    return a === 10 || a === 127 || a === 0 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127) ||
      a >= 224;
  }
  if (ipVersion === 6) {
    const normalized = address.toLowerCase();
    return normalized === '::1' || normalized === '::' ||
      normalized.startsWith('fc') || normalized.startsWith('fd') ||
      normalized.startsWith('fe8') || normalized.startsWith('fe9') ||
      normalized.startsWith('fea') || normalized.startsWith('feb') ||
      normalized.startsWith('::ffff:127.') || normalized.startsWith('::ffff:10.') ||
      normalized.startsWith('::ffff:192.168.') ||
      normalized.startsWith('::ffff:169.254.');
  }
  return true;
}

async function validateSmtpHost(host) {
  if (typeof host !== 'string' || !host.trim()) throw new Error('Missing SMTP host.');
  const hostname = host.trim().toLowerCase();
  if (hostname.length > 253 || hostname.includes('/') || hostname.includes('\\')) {
    throw new Error('Invalid SMTP host.');
  }
  const configured = (process.env.SMTP_ALLOWED_HOSTS || '')
    .split(',')
    .map(value => value.trim().toLowerCase())
    .filter(Boolean);
  if (configured.length > 0 ? !configured.includes(hostname) : !DEFAULT_SMTP_HOSTS.has(hostname)) {
    throw new Error('SMTP host is not allowed.');
  }
  const addresses = net.isIP(hostname)
    ? [{ address: hostname }]
    : await dns.lookup(hostname, { all: true, verbatim: true });
  if (!addresses.length || addresses.some(({ address }) => isPrivateAddress(address))) {
    throw new Error('SMTP host resolves to a disallowed address.');
  }
}

function getPooledTransporter({ host, port, secure, user, pass }) {
  const parsedPort = parseInt(port, 10) || 587;
  const isSecure = typeof secure === 'boolean' ? secure : parsedPort === 465;
  const passHash = crypto.createHash('sha256').update(String(pass || '')).digest('hex').slice(0, 16);
  const key = `${host}:${parsedPort}:${isSecure ? 'ssl' : 'tls'}:${user}:${passHash}`;

  if (transporterPool.has(key)) {
    const existing = transporterPool.get(key);
    // Refresh insertion order for simple LRU eviction
    transporterPool.delete(key);
    transporterPool.set(key, existing);
    return existing;
  }

  if (transporterPool.size >= MAX_POOLED_TRANSPORTERS) {
    const oldestKey = transporterPool.keys().next().value;
    const oldest = transporterPool.get(oldestKey);
    transporterPool.delete(oldestKey);
    try { oldest.close(); } catch { /* ignore */ }
  }

  const transporter = nodemailer.createTransport({
    host,
    port: parsedPort,
    secure: isSecure,
    pool: true,
    maxConnections: SMTP_POOL_MAX_CONNECTIONS,
    maxMessages: SMTP_POOL_MAX_MESSAGES,
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 20000,
    auth: { user, pass }
  });

  transporterPool.set(key, transporter);
  return transporter;
}

function createVerifyTransporter({ host, port, secure, user, pass }) {
  return nodemailer.createTransport({
    host,
    port: parseInt(port, 10) || 587,
    secure: secure === true || secure === 'ssl',
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
    auth: { user, pass }
  });
}

function closeTransporters() {
  for (const transporter of transporterPool.values()) {
    try { transporter.close(); } catch { /* ignore */ }
  }
  transporterPool.clear();
}

function sendMailercloudREST(apiKey, payload) {
  return new Promise((resolve, reject) => {
    const dataString = JSON.stringify(payload);

    const options = {
      hostname: 'api.mailercloud.com',
      port: 443,
      path: '/v1/transactional/send',
      method: 'POST',
      timeout: 15000,
      headers: {
        'Content-Type': 'application/json',
        'Authorization': apiKey,
        'Content-Length': Buffer.byteLength(dataString)
      }
    };

    const req = https.request(options, (res) => {
      let body = '';
      res.on('data', (chunk) => { body += chunk; });
      res.on('end', () => {
        try {
          const parsed = JSON.parse(body);
          if (res.statusCode >= 200 && res.statusCode < 300) {
            resolve(parsed);
          } else {
            const errDetail = parsed.errors || parsed.message || `HTTP ${res.statusCode}`;
            reject(new Error(`Mailercloud API Error: ${typeof errDetail === 'string' ? errDetail : JSON.stringify(errDetail)}`));
          }
        } catch {
          reject(new Error(`Failed to parse Mailercloud response (HTTP ${res.statusCode})`));
        }
      });
    });

    req.on('timeout', () => {
      req.destroy(new Error('Mailercloud API request timed out.'));
    });

    req.on('error', reject);
    req.write(dataString);
    req.end();
  });
}

function detectHttpApiProvider(passVal) {
  const key = String(passVal || '').trim();
  if (key.startsWith('uFUEB-')) return 'mailercloud';
  if (key.startsWith('xkeysib-')) return 'brevo';
  if (key.startsWith('re_')) return 'resend';
  if (key.startsWith('SG.')) return 'sendgrid';
  return null;
}

function formatSmtpError(err, isAdmin = false) {
  const msg = String(err?.message || 'SMTP send failed.');
  const isTimeout = err?.code === 'ETIMEDOUT' || err?.code === 'ESOCKET' || /connection timeout|greeting never received|timed out/i.test(msg);
  if (isTimeout) {
    if (isAdmin) {
      return `${msg} — Note: Render Free web services block outbound SMTP ports 25, 465, and 587. Use Connect Gmail (OAuth) or an HTTPS API key (Brevo "xkeysib-…", Resend "re_…", SendGrid "SG.…", or Mailercloud), or upgrade hosting.`;
    }
    return 'Connection timed out while reaching the mail server. Please use Connect Gmail in Settings or contact your administrator.';
  }
  return msg;
}

function postJsonHttps({ hostname, path, headers, payload, providerName, timeoutMs = 15000 }) {
  return new Promise((resolve, reject) => {
    const dataString = JSON.stringify(payload);
    const req = https.request({
      hostname,
      port: 443,
      path,
      method: 'POST',
      timeout: timeoutMs,
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(dataString),
        ...headers
      }
    }, (res) => {
      let body = '';
      res.on('data', (chunk) => { body += chunk; });
      res.on('end', () => {
        let parsed = {};
        try { parsed = body ? JSON.parse(body) : {}; } catch { /* leave empty */ }
        if (res.statusCode >= 200 && res.statusCode < 300) {
          resolve(parsed);
        } else {
          const errDetail = parsed.message || parsed.errors || parsed.error || body.slice(0, 200) || `HTTP ${res.statusCode}`;
          reject(new Error(`${providerName} API Error (${res.statusCode}): ${typeof errDetail === 'string' ? errDetail : JSON.stringify(errDetail)}`));
        }
      });
    });
    req.on('timeout', () => req.destroy(new Error(`${providerName} API request timed out.`)));
    req.on('error', reject);
    req.write(dataString);
    req.end();
  });
}

function sendBrevoREST(apiKey, { fromName, fromEmail, to, subject, html, unsubscribeUrl }) {
  const payload = {
    sender: { name: fromName || 'MailPilot Studio', email: fromEmail },
    to: [{ email: to }],
    subject,
    htmlContent: html,
    ...(unsubscribeUrl ? {
      headers: {
        'List-Unsubscribe': `<${unsubscribeUrl}>`,
        'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click'
      }
    } : {})
  };
  return postJsonHttps({
    hostname: 'api.brevo.com',
    path: '/v3/smtp/email',
    headers: { 'api-key': apiKey, Accept: 'application/json' },
    payload,
    providerName: 'Brevo'
  });
}

function sendResendREST(apiKey, { fromName, fromEmail, to, subject, html, unsubscribeUrl }) {
  const payload = {
    from: fromName ? `${fromName} <${fromEmail}>` : fromEmail,
    to: [to],
    subject,
    html,
    ...(unsubscribeUrl ? {
      headers: {
        'List-Unsubscribe': `<${unsubscribeUrl}>`,
        'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click'
      }
    } : {})
  };
  return postJsonHttps({
    hostname: 'api.resend.com',
    path: '/emails',
    headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' },
    payload,
    providerName: 'Resend'
  });
}

function sendSendGridREST(apiKey, { fromName, fromEmail, to, subject, html, unsubscribeUrl }) {
  const payload = {
    personalizations: [{ to: [{ email: to }] }],
    from: { email: fromEmail, ...(fromName ? { name: fromName } : {}) },
    subject,
    content: [{ type: 'text/html', value: html }],
    ...(unsubscribeUrl ? {
      headers: {
        'List-Unsubscribe': `<${unsubscribeUrl}>`,
        'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click'
      }
    } : {})
  };
  return postJsonHttps({
    hostname: 'api.sendgrid.com',
    path: '/v3/mail/send',
    headers: { Authorization: `Bearer ${apiKey}` },
    payload,
    providerName: 'SendGrid'
  });
}

module.exports = {
  isPrivateAddress,
  validateSmtpHost,
  getPooledTransporter,
  createVerifyTransporter,
  closeTransporters,
  detectHttpApiProvider,
  formatSmtpError,
  sendMailercloudREST,
  sendBrevoREST,
  sendResendREST,
  sendSendGridREST
};
