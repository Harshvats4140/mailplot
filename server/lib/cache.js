const { createClient } = require('redis');
const { logger } = require('./logger');

const MAX_MEMORY_ENTRIES = 300;
const MAX_CACHE_VALUE_BYTES = 1_500_000;

function createCache({ url = process.env.REDIS_URL, client: injectedClient = null } = {}) {
  const memory = new Map();
  let redis = injectedClient;
  let redisFailed = false;

  if (!redis && url) {
    redis = createClient({
      url,
      socket: {
        connectTimeout: 2000,
        reconnectStrategy: retries => Math.min(retries * 250, 5000)
      }
    });
    redis.on('error', () => {
      // Do not log the URL: it can contain the Redis username and password.
      if (!redisFailed) logger.warn('redis_cache_unavailable_fallback');
      redisFailed = true;
    });
    redis.on('ready', () => { redisFailed = false; });
    redis.connect().then(() => { redisFailed = false; }).catch(() => { redisFailed = true; });
  }

  function remember(key, value, ttlSeconds) {
    memory.delete(key);
    memory.set(key, { value, expiresAt: Date.now() + ttlSeconds * 1000 });
    while (memory.size > MAX_MEMORY_ENTRIES) memory.delete(memory.keys().next().value);
  }

  async function getJSON(key) {
    if (redis?.isReady) {
      try {
        const raw = await redis.get(key);
        if (raw === null) return undefined;
        return JSON.parse(raw);
      } catch {
        redisFailed = true;
      }
    }
    const local = memory.get(key);
    if (!local) return undefined;
    if (local.expiresAt <= Date.now()) {
      memory.delete(key);
      return undefined;
    }
    return local.value;
  }

  async function setJSON(key, value, ttlSeconds = 20) {
    try {
      const raw = JSON.stringify(value);
      if (Buffer.byteLength(raw) > MAX_CACHE_VALUE_BYTES) return false;
      if (redis?.isReady) {
        try {
          await redis.set(key, raw, { EX: ttlSeconds });
          memory.delete(key);
        } catch {
          redisFailed = true;
          remember(key, value, ttlSeconds);
        }
      } else {
        remember(key, value, ttlSeconds);
      }
      return true;
    } catch {
      return false;
    }
  }

  async function deleteKey(key) {
    memory.delete(key);
    if (redis?.isReady) {
      try { await redis.del(key); } catch { redisFailed = true; }
    }
  }

  async function close() {
    if (redis?.isReady) {
      try { await redis.quit(); } catch { /* cache shutdown should not block app shutdown */ }
    }
  }

  return {
    getJSON,
    setJSON,
    deleteKey,
    close,
    redisClient: () => redis,
    isRedisConfigured: () => Boolean(url),
    status: () => redis?.isReady && !redisFailed ? 'redis' : 'memory'
  };
}

const cache = createCache();
const memberKey = (ownerId, scope = 'self') => `mailpilot:cache:members:v1:${ownerId}:${scope}`;

async function invalidateMemberCache(ownerId) {
  if (!ownerId) return;
  await Promise.all([
    cache.deleteKey(memberKey(ownerId, 'self')),
    cache.deleteKey(memberKey(ownerId, 'all'))
  ]);
}

module.exports = { ...cache, createCache, invalidateMemberCache, memberKey };
