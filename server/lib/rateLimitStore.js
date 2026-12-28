const { RedisStore } = require('rate-limit-redis');
const { MemoryStore } = require('express-rate-limit');
const { redisClient, isRedisConfigured } = require('./cache');
const { logger } = require('./logger');

const REDIS_RETRY_DELAY_MS = 5000;
const localFallbacks = new Set();

function status() {
  const client = redisClient();
  return isRedisConfigured() && client?.isReady && localFallbacks.size === 0 ? 'redis' : 'process-local';
}

/**
 * Use shared counters when Redis is configured. The express-rate-limit default
 * in-memory store remains useful for local development, but is per process.
 */
function createRateLimitStore(prefix) {
  const client = redisClient();
  if (!isRedisConfigured() || !client) return undefined;

  const local = new MemoryStore();
  const redisOptions = {
    prefix: `mailpilot:ratelimit:${prefix}:`,
    sendCommand: (...args) => {
      if (!client.isReady) throw new Error('Shared rate limit store is unavailable.');
      return client.sendCommand(args);
    }
  };
  let rateOptions = null;
  let redis = null;
  let initializing = null;
  let retryAfter = 0;
  let fallbackLogged = false;

  function noteFallback() {
    localFallbacks.add(prefix);
    if (fallbackLogged) return;
    fallbackLogged = true;
    logger.warn('shared_rate_limit_fell_back_to_local', { limiter: prefix });
  }

  async function readyRedisStore() {
    if (!client.isReady || !rateOptions || Date.now() < retryAfter) return null;
    if (redis) return redis;
    if (initializing) return initializing;
    initializing = (async () => {
      const candidate = new RedisStore(redisOptions);
      try {
        await candidate.init(rateOptions);
        redis = candidate;
        localFallbacks.delete(prefix);
        fallbackLogged = false;
        return redis;
      } catch {
        retryAfter = Date.now() + REDIS_RETRY_DELAY_MS;
        noteFallback();
        return null;
      } finally {
        initializing = null;
      }
    })();
    return initializing;
  }

  async function callRedis(method, key) {
    const store = await readyRedisStore();
    if (!store) {
      noteFallback();
      return { ok: false };
    }
    try {
      return { ok: true, value: await store[method](key) };
    } catch {
      redis = null;
      retryAfter = Date.now() + REDIS_RETRY_DELAY_MS;
      noteFallback();
      return { ok: false };
    }
  }

  return {
    // Use per-process counters when Redis is unavailable so a Redis outage does not block the site.
    init(options) {
      rateOptions = options;
      local.init(options);
    },
    async increment(key) {
      const result = await callRedis('increment', key);
      return result.ok ? result.value : local.increment(key);
    },
    async decrement(key) {
      const result = await callRedis('decrement', key);
      if (!result.ok) return local.decrement(key);
    },
    async resetKey(key) {
      await local.resetKey(key);
      await callRedis('resetKey', key);
    },
    async get(key) {
      const result = await callRedis('get', key);
      return result.ok ? result.value : local.get(key);
    },
    shutdown() {
      local.shutdown();
    }
  };
}

module.exports = { createRateLimitStore, status };
