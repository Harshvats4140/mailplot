const path = require('path');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');

const {
  PUBLIC_DIR,
  PORT,
  NODE_ENV,
  SUPABASE_URL,
  SUPABASE_ANON_KEY,
  ALLOWED_ORIGINS,
  TRACKING_BASE_URL,
  FRONTEND_HTML,
  assertRequiredEnv
} = require('./lib/config');
const { openStore, registerSubscriptions } = require('./store');
const { createRequireAuth, isAdminUser, attachAdminStore } = require('./middleware/auth');
const { closeTransporters } = require('./lib/smtp');
const { createMembersRouter } = require('./routes/members');
const { createPreferencesRouter } = require('./routes/preferences');
const { createCampaignsRouter } = require('./routes/campaigns');
const { createSettingsRouter } = require('./routes/settings');
const { createLogsRouter } = require('./routes/logs');
const { createSendRouter } = require('./routes/send');
const { createAiRouter } = require('./routes/ai');
const { createAdminsRouter } = require('./routes/admins');
const { createGmailRouter } = require('./routes/gmail');
const { createOutlookRouter } = require('./routes/outlook');
const { createZohoRouter } = require('./routes/zoho');
const { createTemplatesRouter } = require('./routes/templates');
const { createStudioRouter } = require('./routes/studio');
const { createScheduleRouter } = require('./routes/schedule');
const { createSupportRouter } = require('./routes/support');

const app = express();
app.set('trust proxy', 1); // Preserve HTTPS protocol & real client IP behind Render/Railway/Nginx/Cloudflare
const store = openStore();
attachAdminStore(store);
const requireAuth = createRequireAuth(store);

// ── SECURITY HEADERS & CSP ─────────────────────────────────
const connectSrc = [
  "'self'",
  'https://*.supabase.co',
  'wss://*.supabase.co',
  'https://cdn.jsdelivr.net',
  'https://huggingface.co',
  'https://*.huggingface.co',
  'https://*.hf.co',
  'https://raw.githubusercontent.com',
  ...ALLOWED_ORIGINS
];
const useHttpsUpgrade = NODE_ENV === 'production' && /^https:\/\//i.test(TRACKING_BASE_URL);
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", "'unsafe-inline'", "'wasm-unsafe-eval'", 'https://cdn.jsdelivr.net'], // Remaining small pages still use inline scripts; wasm-unsafe-eval for on-device AI
      scriptSrcAttr: ["'unsafe-inline'"], // Allow legacy inline event handlers on smaller pages
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", 'data:', 'https:'],
      fontSrc: ["'self'", 'data:'],
      workerSrc: ["'self'", 'blob:'],
      connectSrc,
      frameSrc: ["'self'", 'blob:', 'data:'],
      objectSrc: ["'none'"],
      baseUri: ["'self'"],
      frameAncestors: ["'self'"],
      ...(useHttpsUpgrade ? { upgradeInsecureRequests: [] } : { upgradeInsecureRequests: null })
    }
  },
  crossOriginEmbedderPolicy: false
}));
app.use((req, res, next) => {
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  next();
});

// ── CORS (strict in production: same-origin + ALLOWED_ORIGINS only) ──
app.use(cors((req, callback) => {
  const origin = req.headers.origin;
  const host = req.get('host');
  const selfOrigins = host ? [`${req.protocol}://${host}`] : [];
  if (host && req.headers['x-forwarded-proto']) {
    const proto = String(req.headers['x-forwarded-proto']).split(',')[0].trim();
    selfOrigins.push(`${proto}://${host}`);
  }
  if (!origin || selfOrigins.includes(origin) || ALLOWED_ORIGINS.includes(origin)) {
    return callback(null, { origin: origin || true, credentials: true });
  }
  return callback(Object.assign(new Error('Not allowed by CORS'), { status: 403 }));
}));

// ── RATE LIMITERS ──────────────────────────────────────────
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  message: { success: false, error: 'Too many requests. Please try again later.' },
  standardHeaders: true,
  legacyHeaders: false
});

const publicSignupLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 120,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: 'Please wait before trying again.' }
});

const sendLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 60,
  message: { success: false, error: 'Send rate limit exceeded. Please slow down.' },
  standardHeaders: true,
  legacyHeaders: false
});

// ── BODY PARSERS ───────────────────────────────────────────
// Mount members router before global 2mb parser so bulk imports can use 15mb limit
app.use(createMembersRouter(store, requireAuth));
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ limit: '2mb', extended: true }));

// ── SAFE STATIC FILE SERVING ───────────────────────────────
app.use('/assets', express.static(path.join(PUBLIC_DIR, 'assets'), { maxAge: '1d' }));
app.use('/css', express.static(path.join(PUBLIC_DIR, 'css')));
app.use('/js', express.static(path.join(PUBLIC_DIR, 'js')));
app.get('/sw.js', (req,res) => res.sendFile(path.join(PUBLIC_DIR, 'sw.js')));
app.get('/', (req, res) => res.sendFile(path.join(PUBLIC_DIR, 'landing.html')));
app.get('/:file', (req, res, next) => {
  if (!FRONTEND_HTML.test(req.params.file)) return next();
  res.sendFile(path.join(PUBLIC_DIR, req.params.file));
});

// ── PUBLIC CONFIG & HEALTH ENDPOINTS ───────────────────────
app.get('/api/config', (req, res) => {
  res.json({
    supabaseUrl: SUPABASE_URL,
    supabaseAnonKey: SUPABASE_ANON_KEY
  });
});

app.get('/api/health', (req, res) => {
  try {
    const dbOk = Boolean(store.overview());
    res.json({
      status: 'ok',
      db: dbOk ? 'ok' : 'degraded',
      kvSync: typeof store.kvStatus === 'function' ? store.kvStatus() : 'unknown',
      uptime: Math.floor(process.uptime()),
      timestamp: new Date().toISOString()
    });
  } catch {
    res.status(503).json({ status: 'error', db: 'unavailable' });
  }
});

// ── API ROUTES ─────────────────────────────────────────────
registerSubscriptions(app, store, requireAuth, isAdminUser);
app.use(createPreferencesRouter(store, authLimiter));
app.use(createCampaignsRouter(store, requireAuth));
app.use(createSettingsRouter(store, requireAuth, sendLimiter));
app.use(createLogsRouter(requireAuth, sendLimiter));
app.use(createSendRouter(store, requireAuth, sendLimiter));
app.use(createAiRouter(store, requireAuth, sendLimiter));
app.use(createAdminsRouter(store, requireAuth));
app.use(createGmailRouter(store, requireAuth));
app.use(createOutlookRouter(store, requireAuth));
app.use(createZohoRouter(store, requireAuth));
app.use(createTemplatesRouter(store, requireAuth));
app.use(createStudioRouter(store, requireAuth, publicSignupLimiter));
app.use(createScheduleRouter(store, requireAuth));
app.use(createSupportRouter(store, requireAuth, sendLimiter));

// ── ERROR HANDLER ──────────────────────────────────────────
app.use((err, req, res, next) => {
  if (err?.type === 'entity.too.large') {
    return res.status(413).json({ success: false, error: 'Request payload is too large.' });
  }
  const status = err?.status || 500;
  if (status >= 500) console.error('Unhandled server error:', err.message);
  res.status(status).json({
    success: false,
    error: status < 500 ? err.message : 'Internal server error.'
  });
});

// ── STARTUP & GRACEFUL SHUTDOWN ────────────────────────────
assertRequiredEnv();

if (require.main === module) {
  store.hydrateFromSupabase().then((count) => {
    if (count > 0) console.log(`   Hydrated ${count} persistent record(s) from Supabase app_kv.`);
  }).catch(() => {});
  const server = app.listen(PORT, () => {
    console.log(`✅ MailPilot SMTP Secure Relay running on http://localhost:${PORT}`);
    console.log(`   Environment: ${NODE_ENV}`);
  });

  const shutdown = (signal) => {
    console.log(`\nReceived ${signal}, shutting down gracefully...`);
    server.close(() => {
      closeTransporters();
      try { store.close(); } catch { /* ignore */ }
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 5000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

module.exports = { app, store };
