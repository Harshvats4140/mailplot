const path = require('path');

// Load .env relative to repository root regardless of cwd
require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env') });
const { logger } = require('./logger');

const ROOT_DIR = path.join(__dirname, '..', '..');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');

const PORT = Number(process.env.PORT) || 3000;
const NODE_ENV = process.env.NODE_ENV || 'production';
const parsedApiTimeout = Number(process.env.API_TIMEOUT_MS);
const API_TIMEOUT_MS = Number.isSafeInteger(parsedApiTimeout) && parsedApiTimeout >= 5000 && parsedApiTimeout <= 300000
  ? parsedApiTimeout
  : 60000;
const parsedApiP95Warning = Number(process.env.API_P95_WARN_MS);
const API_P95_WARN_MS = Number.isSafeInteger(parsedApiP95Warning) && parsedApiP95Warning >= 100
  ? parsedApiP95Warning
  : 1000;

const SUPABASE_URL = process.env.SUPABASE_URL || '';
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || '';
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || '';
const PREFERENCE_SECRET = process.env.PREFERENCE_SECRET || '';
const TRACKING_BASE_URL = process.env.TRACKING_BASE_URL || '';
const LOCAL_CAMPAIGNS = process.env.CAMPAIGN_STORAGE !== 'supabase';

const ADMIN_EMAILS = (process.env.ADMIN_EMAILS || '')
  .split(',')
  .map(value => value.trim().toLowerCase())
  .filter(Boolean);

const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || '')
  .split(',')
  .map(value => value.trim())
  .filter(Boolean);

if (NODE_ENV !== 'production') {
  for (const host of ['localhost', '127.0.0.1']) {
    for (const port of [PORT, 5500, 5501]) {
      const origin = `http://${host}:${port}`;
      if (!ALLOWED_ORIGINS.includes(origin)) ALLOWED_ORIGINS.push(origin);
    }
  }
}

const DEFAULT_SMTP_HOSTS = new Set([
  'smtp.gmail.com',
  'smtp.office365.com',
  'smtp.zoho.com',
  'smtp.zoho.in',
  'smtp.sendgrid.net',
  'smtp.mailgun.org',
  'smtp.mailercloud.com',
  'smtp-relay.brevo.com',
  'smtp.resend.com',
  'email-smtp.us-east-1.amazonaws.com'
]);

const FRONTEND_HTML = /^(?:about|admin|broadcast|campaigns|composer|dashboard|guide|index|landing|login|members|plans|privacy|profile|refund|register|sample-email|setting|stats|studio|support|template|terms|unsubscribe)\.html$/;

function normalizeBaseUrl(raw) {
  const val = String(raw || '').trim().replace(/\/+$/, '');
  if (!val) return '';
  if (/^https?:\/\//i.test(val)) return val;
  if (/^(?:localhost|127\.0\.0\.1)(?::\d+)?$/i.test(val)) return `http://${val}`;
  return `https://${val}`;
}

function isLocalUrl(url) {
  try {
    const { hostname } = new URL(url);
    return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1';
  } catch {
    return true;
  }
}

function resolvePublicBaseUrl(req, clientOverride = '') {
  const envUrl =
    normalizeBaseUrl(process.env.TRACKING_BASE_URL) ||
    normalizeBaseUrl(process.env.RENDER_EXTERNAL_URL) ||
    (process.env.RAILWAY_PUBLIC_DOMAIN ? normalizeBaseUrl(process.env.RAILWAY_PUBLIC_DOMAIN) : '');
  if (envUrl) return envUrl;

  const clientUrl = typeof clientOverride === 'string' ? normalizeBaseUrl(clientOverride) : '';
  if (clientUrl && !isLocalUrl(clientUrl)) return clientUrl;

  const forwardedHost = req?.headers?.['x-forwarded-host'];
  const host = (forwardedHost ? String(forwardedHost).split(',')[0].trim() : req?.get?.('host')) || '';
  if (host) {
    const forwardedProto = req?.headers?.['x-forwarded-proto'];
    const proto = forwardedProto ? String(forwardedProto).split(',')[0].trim() : (req.protocol || 'http');
    return `${proto}://${host}`.replace(/\/+$/, '');
  }

  return `http://localhost:${PORT}`;
}

function assertRequiredEnv() {
  const required = ['SUPABASE_URL', 'SUPABASE_ANON_KEY', 'SUPABASE_SERVICE_ROLE_KEY'];
  if (NODE_ENV === 'production') required.push('ENCRYPTION_KEY', 'PREFERENCE_SECRET');
  const missing = required.filter(k => typeof process.env[k] !== 'string' || !process.env[k].trim());
  if (missing.length > 0) {
    logger.fatal('required_environment_missing', { variables: missing });
    process.exit(1);
  }
  const placeholders = required.filter(key => /^(?:your[-_ ]|replace[-_ ]|change[-_ ]?me\b|<)/i.test(String(process.env[key] || '').trim()));
  if (placeholders.length > 0) {
    logger.fatal('required_environment_placeholder_detected', { variables: placeholders });
    process.exit(1);
  }
  if (NODE_ENV === 'production') {
    let validSupabaseUrl = false;
    try {
      const parsed = new URL(SUPABASE_URL);
      validSupabaseUrl = parsed.protocol === 'https:' && parsed.hostname !== 'your-project.supabase.co';
    } catch { /* reported below */ }
    if (!validSupabaseUrl) {
      logger.fatal('production_supabase_url_invalid', { variable: 'SUPABASE_URL' });
      process.exit(1);
    }
  }
  if (NODE_ENV === 'production') {
    const invalid = ['ENCRYPTION_KEY', 'PREFERENCE_SECRET'].filter(key =>
      String(process.env[key] || '').trim().length < 32 ||
      String(process.env[key] || '').trim() === String(process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim()
    );
    if (invalid.length) {
      logger.fatal('production_secret_validation_failed', { variables: invalid });
      process.exit(1);
    }
    if (String(process.env.MAILPILOT_DB || '').trim() === ':memory:') {
      logger.fatal('production_database_must_be_persistent', { variable: 'MAILPILOT_DB' });
      process.exit(1);
    }
  }
}

function appendMailPilotBranding(html) {
  const input = String(html || '');
  if (/data-mp-branding=|Powered by\s*(?:<[^>]+>\s*)*Ascent Circle/i.test(input)) return input;
  const badge = [
    '<!-- MailPilot Branding -->',
    '<div data-mp-branding="1" style="margin:18px auto 6px;max-width:600px;padding:12px 16px;text-align:center;font-family:Arial,sans-serif;font-size:11px;line-height:1.5;color:#6b7280;">',
    'Sent with <a href="https://www.mailpilot.cv" target="_blank" rel="noopener" style="color:#2453dd;font-weight:700;text-decoration:none;">MailPilot Studio</a>',
    ' &nbsp;&middot;&nbsp; Powered by <a href="https://ascentcircle.in" target="_blank" rel="noopener" style="color:#374151;font-weight:600;text-decoration:none;">Ascent Circle</a>',
    '</div>'
  ].join('');
  return /<\/body>/i.test(input) ? input.replace(/<\/body>/i, `${badge}\n</body>`) : `${input}\n${badge}`;
}

function hasPaidFeature(store, userId) {
  try {
    const sub = store.subscription(userId);
    const planId = String(sub?.current?.plan || 'free').toLowerCase();
    return ['campaigns', 'unlimited-month', 'unlimited-year', 'pro', 'premium', 'business', 'enterprise'].includes(planId);
  } catch {
    return false;
  }
}

function ensureEmailCompatibility(html) {
  let out = String(html || '').trim();
  const compatMeta = [
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width,initial-scale=1">',
    '<meta http-equiv="X-UA-Compatible" content="IE=edge">',
    '<meta name="x-apple-disable-message-reformatting">',
    '<meta name="format-detection" content="telephone=no,address=no,email=no,date=no,url=no">',
    '<meta name="color-scheme" content="light dark">',
    '<meta name="supported-color-schemes" content="light dark">',
    '<!--[if mso]><noscript><xml><o:OfficeDocumentSettings><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml></noscript><![endif]-->',
    '<style data-mp-compat="1">',
    'table,td{mso-table-lspace:0pt;mso-table-rspace:0pt;border-collapse:collapse}',
    'img{-ms-interpolation-mode:bicubic;border:0;height:auto;line-height:100%;outline:none;text-decoration:none;max-width:100%}',
    'body{margin:0;padding:0;width:100%!important;-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%}',
    'a[x-apple-data-detectors]{color:inherit!important;text-decoration:none!important}',
    '@media only screen and (max-width:620px){table[width="600"],table[width="680"],table[width="520"],.mp-container{width:100%!important;max-width:100%!important}td{padding-left:16px!important;padding-right:16px!important}img{width:auto!important;max-width:100%!important;height:auto!important}a.mp-btn{display:block!important;width:100%!important;box-sizing:border-box!important;text-align:center!important}}',
    '</style>'
  ].join('');
  if (/data-mp-compat="1"/.test(out)) return out;
  if (/<\/head>/i.test(out)) {
    return out.replace(/<\/head>/i, `${compatMeta}\n</head>`);
  }
  return `<!DOCTYPE html><html lang="en" xmlns="http://www.w3.org/1999/xhtml" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office"><head>${compatMeta}</head><body>${out}</body></html>`;
}

module.exports = {
  ROOT_DIR,
  PUBLIC_DIR,
  PORT,
  NODE_ENV,
  API_TIMEOUT_MS,
  API_P95_WARN_MS,
  SUPABASE_URL,
  SUPABASE_ANON_KEY,
  SUPABASE_SERVICE_ROLE_KEY,
  ENCRYPTION_KEY,
  PREFERENCE_SECRET,
  TRACKING_BASE_URL,
  LOCAL_CAMPAIGNS,
  ADMIN_EMAILS,
  ALLOWED_ORIGINS,
  DEFAULT_SMTP_HOSTS,
  FRONTEND_HTML,
  normalizeBaseUrl,
  isLocalUrl,
  resolvePublicBaseUrl,
  appendMailPilotBranding,
  hasPaidFeature,
  ensureEmailCompatibility,
  assertRequiredEnv
};
