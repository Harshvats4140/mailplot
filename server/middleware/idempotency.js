const crypto = require('node:crypto');
const { redisClient } = require('../lib/cache');

const TTL_SECONDS = 24 * 60 * 60;
const MAX_RESPONSE_BYTES = 1_000_000;
const KEY_PATTERN = /^[A-Za-z0-9._:-]{16,128}$/;

function requestDigest(body) {
  return crypto.createHash('sha256').update(JSON.stringify(body ?? null)).digest('hex');
}

function scopedKey(userId, method, path, idempotencyKey) {
  const scope = `${userId}\0${method}\0${path}\0${idempotencyKey}`;
  return `mailpilot:idempotency:v1:${crypto.createHash('sha256').update(scope).digest('hex')}`;
}

function createIdempotencyMiddleware({
  required = false,
  clientProvider = redisClient,
  production = process.env.NODE_ENV === 'production',
  now = Date.now,
  memory = new Map()
} = {}) {
  return async function idempotencyMiddleware(req, res, next) {
    const key = req.get('Idempotency-Key');
    if (!key) {
      if (required) return res.status(428).json({
        success: false,
        code: 'IDEMPOTENCY_KEY_REQUIRED',
        error: 'Send requests require an Idempotency-Key header.'
      });
      return next();
    }
    if (!KEY_PATTERN.test(key)) {
      return res.status(400).json({
        success: false,
        code: 'INVALID_IDEMPOTENCY_KEY',
        error: 'Idempotency-Key must be 16–128 letters, numbers, dots, underscores, colons, or hyphens.'
      });
    }
    if (!req.user?.id) return res.status(401).json({ success: false, error: 'Authentication required.' });

    const redis = clientProvider();
    if (!redis?.isReady && production && required) {
      return res.status(503).json({
        success: false,
        code: 'IDEMPOTENCY_STORE_UNAVAILABLE',
        error: 'Safe request deduplication is temporarily unavailable. Please retry shortly.'
      });
    }

    const storageKey = scopedKey(req.user.id, req.method, req.originalUrl || req.path, key);
    const bodyHash = requestDigest(req.body);
    const reservation = { bodyHash, state: 'processing', startedAt: now() };
    let stored;

    try {
      if (redis?.isReady) {
        const claimed = await redis.set(storageKey, JSON.stringify(reservation), { NX: true, EX: TTL_SECONDS });
        if (claimed === 'OK') stored = reservation;
        else {
          const raw = await redis.get(storageKey);
          stored = raw ? JSON.parse(raw) : null;
        }
      } else {
        const existing = memory.get(storageKey);
        if (existing && existing.expiresAt > now()) stored = existing.value;
        else {
          stored = reservation;
          memory.set(storageKey, { value: reservation, expiresAt: now() + TTL_SECONDS * 1000 });
        }
      }
    } catch {
      return res.status(503).json({
        success: false,
        code: 'IDEMPOTENCY_STORE_UNAVAILABLE',
        error: 'Safe request deduplication is temporarily unavailable. Please retry shortly.'
      });
    }

    if (!stored) {
      // A reservation expired between SET NX and GET; attempt to claim it once.
      try {
        const claimed = redis?.isReady
          ? await redis.set(storageKey, JSON.stringify(reservation), { NX: true, EX: TTL_SECONDS })
          : null;
        if (claimed === 'OK') stored = reservation;
      } catch { /* handled as in-progress below */ }
      if (!stored) return res.status(409).json({
        success: false,
        code: 'IDEMPOTENCY_IN_PROGRESS',
        error: 'A request with this idempotency key is already being processed.'
      });
    }

    if (stored.bodyHash !== bodyHash) {
      return res.status(409).json({
        success: false,
        code: 'IDEMPOTENCY_KEY_REUSED',
        error: 'This idempotency key was already used with a different request body.'
      });
    }
    if (stored.state === 'complete') {
      if (!Object.hasOwn(stored, 'body')) return res.status(409).json({
        success: false,
        code: 'IDEMPOTENCY_RESULT_EXPIRED',
        error: 'The request already completed, but its response was too large to replay.'
      });
      res.set('Idempotency-Replayed', 'true');
      return res.status(stored.status || 200).json(stored.body);
    }
    if (stored !== reservation) {
      return res.status(409).json({
        success: false,
        code: 'IDEMPOTENCY_IN_PROGRESS',
        error: 'A request with this idempotency key is already being processed.'
      });
    }

    const originalJson = res.json.bind(res);
    let responseStarted = false;
    res.json = function idempotentJson(body) {
      if (responseStarted) return this;
      responseStarted = true;
      let serialized;
      try { serialized = JSON.stringify(body); }
      catch { serialized = undefined; }
      const saved = {
        bodyHash,
        state: 'complete',
        status: res.statusCode || 200,
        ...(serialized && Buffer.byteLength(serialized) <= MAX_RESPONSE_BYTES ? { body } : {}),
        completedAt: now()
      };
      const persist = redis?.isReady
        ? redis.set(storageKey, JSON.stringify(saved), { EX: TTL_SECONDS })
        : Promise.resolve().then(() => memory.set(storageKey, {
          value: saved,
          expiresAt: now() + TTL_SECONDS * 1000
        }));

      Promise.resolve(persist).then(() => originalJson(body)).catch(() => {
        if (!res.headersSent) {
          res.status(503);
          originalJson({
            success: false,
            code: 'IDEMPOTENCY_STORE_UNAVAILABLE',
            error: 'The request completed but its result could not be recorded. Do not retry with a new key.'
          });
        }
      });
      return this;
    };
    return next();
  };
}

module.exports = { createIdempotencyMiddleware, requestDigest, scopedKey, KEY_PATTERN, TTL_SECONDS };
