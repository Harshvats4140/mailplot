const crypto = require('crypto');
const { logger } = require('./logger');

function getEncryptionKey() {
  const raw = process.env.ENCRYPTION_KEY || '';
  if (!raw) throw new Error('Encryption key is not configured.');
  return crypto.createHash('sha256').update(raw).digest();
}

function getLegacyKey() {
  const raw = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.ENCRYPTION_KEY || '';
  if (!raw) throw new Error('Encryption key is not configured.');
  return crypto.createHash('sha256').update(raw).digest();
}

/**
 * Encrypt sensitive text using AES-256-GCM (authenticated encryption).
 * Format: gcm:<ivHex>:<authTagHex>:<ciphertextHex>
 */
function encrypt(text) {
  if (!text) return '';
  try {
    const key = getEncryptionKey();
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    const encrypted = Buffer.concat([cipher.update(String(text), 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return `gcm:${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
  } catch (err) {
    logger.error('credential_encryption_failed', { error_name: err?.name || 'Error', error_code: err?.code });
    return '';
  }
}

/**
 * Decrypt AES-256-GCM (`gcm:...`) or legacy AES-256-CBC (`enc:...`) values.
 * Plaintext values without a recognized prefix are returned unchanged.
 */
function decrypt(text) {
  if (!text || typeof text !== 'string') return '';
  if (text.startsWith('gcm:')) {
    const parts = text.split(':');
    if (parts.length !== 4) return '';
    const iv = Buffer.from(parts[1], 'hex');
    const tag = Buffer.from(parts[2], 'hex');
    const encrypted = Buffer.from(parts[3], 'hex');
    const rawKeys = [process.env.ENCRYPTION_KEY, process.env.SUPABASE_SERVICE_ROLE_KEY].filter(Boolean);
    for (const raw of [...new Set(rawKeys)]) {
      try {
        const decipher = crypto.createDecipheriv('aes-256-gcm', crypto.createHash('sha256').update(raw).digest(), iv);
        decipher.setAuthTag(tag);
        return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8');
      } catch { /* try a previous key so existing encrypted settings survive key rotation */ }
    }
    return '';
  }
  if (text.startsWith('enc:')) {
    try {
      const parts = text.split(':');
      if (parts.length !== 3) return '';
      const iv = Buffer.from(parts[1], 'hex');
      const encrypted = parts[2];
      const key = getLegacyKey();
      const decipher = crypto.createDecipheriv('aes-256-cbc', key, iv);
      let decrypted = decipher.update(encrypted, 'hex', 'utf8');
      decrypted += decipher.final('utf8');
      return decrypted;
    } catch {
      return '';
    }
  }
  return text;
}

function timingSafeEqualText(left, right) {
  const a = Buffer.from(String(left || ''));
  const b = Buffer.from(String(right || ''));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function preferenceSecret() {
  return process.env.PREFERENCE_SECRET || '';
}

function preferenceSecretsForVerification() {
  return [...new Set([process.env.PREFERENCE_SECRET, process.env.SUPABASE_SERVICE_ROLE_KEY].filter(Boolean))];
}

function createPreferenceToken(email, id, action, scope = {}) {
  const secret = preferenceSecret();
  if (!secret) throw new Error('Preference signing is not configured.');
  const ownerId = typeof scope?.ownerId === 'string' ? scope.ownerId.trim() : '';
  const ownerEmail = typeof scope?.ownerEmail === 'string' ? scope.ownerEmail.trim().toLowerCase() : '';
  const payload = Buffer.from(JSON.stringify({
    email: String(email).trim().toLowerCase(),
    id: typeof id === 'string' ? id : '',
    ...(ownerId ? { ownerId } : {}),
    ...(ownerEmail ? { ownerEmail } : {}),
    action,
    exp: Math.floor(Date.now() / 1000) + (180 * 24 * 60 * 60)
  })).toString('base64url');
  const signature = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  return `${payload}.${signature}`;
}

function verifyPreferenceToken(token, action) {
  if (typeof token !== 'string' || !token.includes('.')) return null;
  const [payload, signature, ...extra] = token.split('.');
  if (!payload || !signature || extra.length) return null;
  const signatureMatches = preferenceSecretsForVerification().some(secret => {
    const expected = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
    return timingSafeEqualText(signature, expected);
  });
  if (!signatureMatches) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!data || data.action !== action || typeof data.email !== 'string' ||
        typeof data.exp !== 'number' || data.exp <= Math.floor(Date.now() / 1000)) return null;
    return data;
  } catch {
    return null;
  }
}

function signClickUrl(eventId, targetUrl) {
  const secret = preferenceSecret();
  if (!secret) throw new Error('Click signing is not configured.');
  return crypto.createHmac('sha256', secret)
    .update(`click:${eventId}:${targetUrl}`)
    .digest('base64url')
    .slice(0, 24);
}

function verifyClickUrl(eventId, targetUrl, sig) {
  if (!eventId || !targetUrl || !sig) return false;
  try {
    const parsed = new URL(targetUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    return preferenceSecretsForVerification().some(secret => {
      const expected = crypto.createHmac('sha256', secret)
        .update(`click:${eventId}:${targetUrl}`)
        .digest('base64url')
        .slice(0, 24);
      return timingSafeEqualText(sig, expected);
    });
  } catch {
    return false;
  }
}

module.exports = {
  encrypt,
  decrypt,
  timingSafeEqualText,
  createPreferenceToken,
  verifyPreferenceToken,
  signClickUrl,
  verifyClickUrl
};
