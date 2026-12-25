const path = require('path');

// Load .env relative to repository root regardless of cwd
require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env') });

const ROOT_DIR = path.join(__dirname, '..', '..');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');

const PORT = Number(process.env.PORT) || 3000;
const NODE_ENV = process.env.NODE_ENV || 'production';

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

const FRONTEND_HTML = /^(?:admin|broadcast|composer|dashboard|guide|index|landing|login|members|plans|privacy|profile|register|sample-email|setting|stats|studio|support|template|terms|unsubscribe)\.html$/;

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
  const missing = required.filter(k => !process.env[k]);
  if (missing.length > 0) {
    console.error(`❌ Missing required environment variables: ${missing.join(', ')}`);
    console.error('   Copy .env.example to .env and fill in your values.');
    process.exit(1);
  }
}

module.exports = {
  ROOT_DIR,
  PUBLIC_DIR,
  PORT,
  NODE_ENV,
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
  assertRequiredEnv
};
