const path = require('path');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const { rateLimit } = require('express-rate-limit');

const {
  PUBLIC_DIR,
  PORT,
  NODE_ENV,
  API_TIMEOUT_MS,
  API_P95_WARN_MS,
  SUPABASE_URL,
  SUPABASE_ANON_KEY,
  ALLOWED_ORIGINS,
  TRACKING_BASE_URL,
  FRONTEND_HTML,
  assertRequiredEnv
} = require('./lib/config');
assertRequiredEnv();
const { configureHttpPool, closeHttpPool } = require('./lib/httpPool');
configureHttpPool();
const { openStore, registerSubscriptions } = require('./store');
const { createRequireAuth, isAdminUser, attachAdminStore } = require('./middleware/auth');
const { closeTransporters } = require('./lib/smtp');
const { status: cacheStatus, close: closeCache } = require('./lib/cache');
const { createRateLimitStore, status: rateLimitStatus } = require('./lib/rateLimitStore');
const { brotli } = require('./lib/brotli');
const { createSessionRouter } = require('./routes/session');
const { createBackupManager, enabledByEnvironment } = require('./lib/backup');
const { logger } = require('./lib/logger');
const { shutdownTelemetry, telemetryEnabled } = require('./instrumentation');
const { requestObservability, apiRequestTimeout, apiLatencySummary } = require('./middleware/observability');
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
const backupManager = createBackupManager({ store, enabled: enabledByEnvironment() });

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
  'https://pagead2.googlesyndication.com',
  'https://googleads.g.doubleclick.net',
  'https://tpc.googlesyndication.com',
  'https://ep1.adtrafficquality.google',
  'https://ep2.adtrafficquality.google',
  'https://checkout.razorpay.com',
  'https://api.razorpay.com',
  ...ALLOWED_ORIGINS
];
const useHttpsUpgrade = NODE_ENV === 'production' && /^https:\/\//i.test(TRACKING_BASE_URL);
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: [
        "'self'",
        "'wasm-unsafe-eval'",
        'https://cdn.jsdelivr.net',
        'https://pagead2.googlesyndication.com',
        'https://googleads.g.doubleclick.net',
        'https://tpc.googlesyndication.com',
        'https://ep2.adtrafficquality.google',
        'https://checkout.razorpay.com'
      ],
      scriptSrcAttr: ["'none'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", 'data:', 'https:'],
      fontSrc: ["'self'", 'data:'],
      workerSrc: ["'self'", 'blob:'],
      connectSrc,
      frameSrc: [
        "'self'",
        'blob:',
        'data:',
        'https://googleads.g.doubleclick.net',
        'https://tpc.googlesyndication.com',
        'https://www.google.com',
        'https://ep2.adtrafficquality.google',
        'https://checkout.razorpay.com',
        'https://api.razorpay.com'
      ],
      objectSrc: ["'none'"],
      baseUri: ["'self'"],
      frameAncestors: ["'self'"],
      ...(useHttpsUpgrade ? { upgradeInsecureRequests: [] } : { upgradeInsecureRequests: null })
    }
  },
  crossOriginEmbedderPolicy: false
}));
app.use(brotli);
app.use((req, res, next) => {
  if (req.path.startsWith('/api/') || req.path === '/stats' || req.path === '/send') {
    res.setHeader('Cache-Control', 'private, no-store');
  }
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  next();
});
app.use(requestObservability);
app.use(apiRequestTimeout(API_TIMEOUT_MS));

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
  legacyHeaders: false,
  store: createRateLimitStore('auth'),
  passOnStoreError: false
});

const publicSignupLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 120,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: 'Please wait before trying again.' },
  store: createRateLimitStore('public-signup'),
  passOnStoreError: false
});

const sendLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 60,
  message: { success: false, error: 'Send rate limit exceeded. Please slow down.' },
  standardHeaders: true,
  legacyHeaders: false,
  store: createRateLimitStore('send'),
  passOnStoreError: false
});

// ── BODY PARSERS ───────────────────────────────────────────
// Mount members router before global 2mb parser so bulk imports can use 15mb limit
app.use(createMembersRouter(store, requireAuth));
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ limit: '2mb', extended: true }));
app.use(createSessionRouter(authLimiter));

// ── SAFE STATIC FILE SERVING ───────────────────────────────
app.use('/assets', express.static(path.join(PUBLIC_DIR, 'assets'), { maxAge: '1d' }));
app.use('/css', express.static(path.join(PUBLIC_DIR, 'css')));
app.use('/js', express.static(path.join(PUBLIC_DIR, 'js')));
app.get('/sw.js', (req,res) => res.sendFile(path.join(PUBLIC_DIR, 'sw.js')));
app.get('/ads.txt', (req, res) => res.sendFile(path.join(PUBLIC_DIR, 'ads.txt')));
app.get('/robots.txt', (req, res) => res.sendFile(path.join(PUBLIC_DIR, 'robots.txt')));
app.get('/sitemap.xml', (req, res) => res.sendFile(path.join(PUBLIC_DIR, 'sitemap.xml')));
app.get('/63758971564b49ca954647fc012fb083.txt', (req, res) => res.sendFile(path.join(PUBLIC_DIR, '63758971564b49ca954647fc012fb083.txt')));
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
      cache: cacheStatus(),
      dataStore: 'sqlite-local',
      sharedRateLimits: rateLimitStatus(),
      scaling: 'single-instance-only',
      latency: { ...apiLatencySummary(), warningThresholdMs: API_P95_WARN_MS },
      backups: backupManager.status(),
      telemetry: { enabled: telemetryEnabled() },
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

app.get('*', (req, res) => {
  if (req.path.startsWith('/api/')) return res.status(404).json({ success: false, error: 'Route not found.' });
  if (req.accepts('html')) return res.status(404).sendFile(path.join(PUBLIC_DIR, '404.html'));
  res.sendStatus(404);
});

// ── ERROR HANDLER ──────────────────────────────────────────
app.use((err, req, res, next) => {
  if (err?.type === 'entity.too.large') {
    return res.status(413).json({ success: false, error: 'Request payload is too large.' });
  }
  const status = err?.status || 500;
  if (status >= 500) logger.error('unhandled_server_error', {
    request_id: req.requestId,
    error_name: err?.name || 'Error',
    error_code: err?.code || `HTTP_${status}`
  });
  res.status(status).json({
    success: false,
    error: status < 500 ? err.message : 'Internal server error.'
  });
});

// ── STARTUP & GRACEFUL SHUTDOWN ────────────────────────────
if (require.main === module) {
  (async () => {
    try {
      const count = await store.hydrateFromSupabase();
      if (count > 0) logger.info('persistent_records_hydrated', { record_count: count });
    } catch (error) {
      logger.warn('persistent_hydration_failed', { error_name: error?.name || 'Error' });
    }
    backupManager.start();
    const { checkAndSendRenewalReminders } = require('./lib/welcomeEmail');
    const renewalBootTimer = setTimeout(() => { void checkAndSendRenewalReminders(store, 3).catch(() => {}); }, 30_000);
    renewalBootTimer.unref();
    const renewalInterval = setInterval(() => { void checkAndSendRenewalReminders(store, 3).catch(() => {}); }, 6 * 60 * 60 * 1000);
    renewalInterval.unref();

    const server = app.listen(PORT, () => {
      server.requestTimeout = 30000;
      server.headersTimeout = 60000;
      server.keepAliveTimeout = 5000;
      server.setTimeout(API_TIMEOUT_MS + 5000);
      logger.info('server_started', { port: PORT, environment: NODE_ENV, api_timeout_ms: API_TIMEOUT_MS });
    });

    let shuttingDown = false;
    const shutdown = (signal) => {
      if (shuttingDown) return;
      shuttingDown = true;
      backupManager.stop();
      logger.info('server_shutdown_started', { signal });
      const configuredShutdownMs = Number(process.env.SHUTDOWN_TIMEOUT_MS);
      const shutdownTimeoutMs = Number.isSafeInteger(configuredShutdownMs) && configuredShutdownMs >= 5000 && configuredShutdownMs <= 120000
        ? configuredShutdownMs
        : 25000;
      const forceExitTimer = setTimeout(() => process.exit(1), shutdownTimeoutMs);
      forceExitTimer.unref();
      server.close(async () => {
        closeTransporters();
        await closeHttpPool().catch(() => {});
        await backupManager.waitForIdle().catch(() => {});
        await closeCache();
        await shutdownTelemetry().catch(() => {});
        try { store.close(); } catch { /* ignore */ }
        logger.info('server_shutdown_completed', { signal });
        clearTimeout(forceExitTimer);
        process.exit(0);
      });
    };

    process.on('SIGTERM', () => shutdown('SIGTERM'));
    process.on('SIGINT', () => shutdown('SIGINT'));
  })().catch(error => {
    logger.fatal('server_start_failed', { error_name: error?.name || 'Error', error_code: error?.code });
    process.exitCode = 1;
  });
}

module.exports = { app, store, backupManager };
