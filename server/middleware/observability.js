const crypto = require('node:crypto');
const { context, metrics, trace } = require('@opentelemetry/api');
const { API_P95_WARN_MS, API_TIMEOUT_MS } = require('../lib/config');
const { logger } = require('../lib/logger');

const WINDOW_MS = 5 * 60 * 1000;
const MAX_SAMPLES = 5000;
const samples = [];
let lastPruneAt = 0;
let lastLatencyWarningAt = 0;

const meter = metrics.getMeter('mailpilot-api');
const requestDuration = meter.createHistogram('http.server.request.duration', {
  description: 'Duration of completed MailPilot API requests',
  unit: 's'
});

function requestIdFrom(req) {
  const incoming = req.get('x-request-id');
  return typeof incoming === 'string' && /^[a-zA-Z0-9._:-]{1,128}$/.test(incoming)
    ? incoming
    : crypto.randomUUID();
}

function routeName(req) {
  const routePath = req.route?.path;
  if (typeof routePath === 'string') return `${req.baseUrl || ''}${routePath}`.slice(0, 200);
  if (Array.isArray(routePath)) return `${req.baseUrl || ''}${routePath[0] || '/unknown'}`.slice(0, 200);
  return req.path?.startsWith('/api/') ? '/api/unmatched' : (req.path || '/').slice(0, 100);
}

function pruneSamples(now = Date.now()) {
  if (now - lastPruneAt < 10000) return;
  lastPruneAt = now;
  let firstLive = 0;
  while (firstLive < samples.length && samples[firstLive].at < now - WINDOW_MS) firstLive++;
  if (firstLive) samples.splice(0, firstLive);
}

function percentile(values, fraction) {
  if (!values.length) return null;
  const sorted = values.slice().sort((a, b) => a - b);
  return Math.round(sorted[Math.max(0, Math.ceil(sorted.length * fraction) - 1)] * 10) / 10;
}

function apiLatencySummary(now = Date.now()) {
  pruneSamples(now);
  const durations = samples.map(sample => sample.durationMs);
  const errors = samples.reduce((count, sample) => count + (sample.status >= 500 ? 1 : 0), 0);
  return {
    windowSeconds: WINDOW_MS / 1000,
    requestCount: samples.length,
    p50Ms: percentile(durations, 0.5),
    p95Ms: percentile(durations, 0.95),
    p99Ms: percentile(durations, 0.99),
    errorRate: samples.length ? Math.round((errors / samples.length) * 10000) / 10000 : null
  };
}

function requestObservability(req, res, next) {
  const requestId = requestIdFrom(req);
  req.requestId = requestId;
  res.setHeader('X-Request-ID', requestId);
  const isApi = req.path.startsWith('/api/') || ['/send', '/stats', '/clear-stats'].includes(req.path);
  if (!isApi) return next();

  const startedAt = process.hrtime.bigint();
  let recorded = false;
  const finish = () => {
    if (recorded) return;
    recorded = true;
    const durationMs = Number(process.hrtime.bigint() - startedAt) / 1_000_000;
    const status = res.writableFinished ? res.statusCode : 499;
    const route = routeName(req);
    const now = Date.now();
    pruneSamples(now);
    samples.push({ at: now, durationMs, status });
    if (samples.length > MAX_SAMPLES) samples.splice(0, samples.length - MAX_SAMPLES);

    requestDuration.record(durationMs / 1000, {
      'http.request.method': req.method,
      'http.route': route,
      'http.response.status_code': status
    });
    const activeSpan = trace.getSpan(context.active());
    const spanContext = activeSpan?.spanContext?.();
    logger[status >= 500 ? 'error' : 'info']('http_request_completed', {
      request_id: requestId,
      ...(spanContext?.traceId ? { trace_id: spanContext.traceId } : {}),
      ...(req.get('cf-ray') ? { cf_ray: String(req.get('cf-ray')).slice(0, 128) } : {}),
      method: req.method,
      route,
      status_code: status,
      duration_ms: Math.round(durationMs * 10) / 10,
      content_length: Number(req.headers['content-length']) || 0
    });

    if (now - lastLatencyWarningAt >= 30000) {
      lastLatencyWarningAt = now;
      const summary = apiLatencySummary(now);
      if (summary.requestCount >= 20 && summary.p95Ms > API_P95_WARN_MS) {
        logger.warn('api_p95_latency_threshold_exceeded', {
          p95_ms: summary.p95Ms,
          warning_threshold_ms: API_P95_WARN_MS,
          sample_count: summary.requestCount,
          window_seconds: summary.windowSeconds
        });
      }
    }
  };
  res.once('finish', finish);
  res.once('close', finish);
  next();
}

function apiRequestTimeout(timeoutMs = API_TIMEOUT_MS) {
  const boundedMs = Math.max(1000, Math.min(Number(timeoutMs) || API_TIMEOUT_MS, 300000));
  return function requestTimeoutMiddleware(req, res, next) {
    if (!(req.path.startsWith('/api/') || req.path === '/send')) return next();
    const timeout = setTimeout(() => {
      if (res.writableEnded || res.destroyed) return;
      if (res.headersSent) return res.destroy();
      res.status(504).json({
        success: false,
        code: 'API_TIMEOUT',
        error: 'The request exceeded the server time limit.'
      });
    }, boundedMs);
    timeout.unref();
    const clear = () => clearTimeout(timeout);
    res.once('finish', clear);
    res.once('close', clear);
    next();
  };
}

function resetApiLatencySamples() {
  samples.length = 0;
  lastPruneAt = 0;
  lastLatencyWarningAt = 0;
}

module.exports = {
  requestObservability,
  apiRequestTimeout,
  apiLatencySummary,
  resetApiLatencySamples,
  requestIdFrom,
  routeName
};
