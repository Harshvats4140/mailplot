const MAX_MEMORY_ENTRIES = 300;
const MAX_CACHE_VALUE_BYTES = 1_500_000;

function createCache() {
  const memory = new Map();

  function remember(key, value, ttlSeconds) {
    memory.delete(key);
    memory.set(key, { value, expiresAt: Date.now() + ttlSeconds * 1000 });
    while (memory.size > MAX_MEMORY_ENTRIES) memory.delete(memory.keys().next().value);
  }

  async function getJSON(key) {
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
      remember(key, JSON.parse(raw), ttlSeconds);
      return true;
    } catch {
      return false;
    }
  }

  async function deleteKey(key) {
    memory.delete(key);
  }

  async function close() {
    memory.clear();
  }

  return {
    getJSON,
    setJSON,
    deleteKey,
    close,
    redisClient: () => null,
    isRedisConfigured: () => false,
    status: () => 'memory'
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
