const https = require('https');
const crypto = require('crypto');
const dns = require('node:dns').promises;
const net = require('node:net');
const nodemailer = require('nodemailer');
const { DEFAULT_SMTP_HOSTS } = require('./config');

const MAX_POOLED_TRANSPORTERS = 20;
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
    maxConnections: 3,
    maxMessages: 100,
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

module.exports = {
  isPrivateAddress,
  validateSmtpHost,
  getPooledTransporter,
  createVerifyTransporter,
  closeTransporters,
  sendMailercloudREST
};
