const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createCache, memberKey } = require('../server/lib/cache');

test('Redis cache stores owner-scoped JSON with an expiry and deletes it', async () => {
  const values = new Map();
  const expiries = new Map();
  const client = {
    isReady: true,
    async get(key) { return values.get(key) ?? null; },
    async set(key, value, options) {
      values.set(key, value);
      expiries.set(key, options.EX);
    },
    async del(key) { return values.delete(key) ? 1 : 0; },
    async quit() {}
  };
  const cache = createCache({ client });
  const key = memberKey('user-123', 'self');
  const data = { success: true, data: [{ email: 'reader@example.test' }] };

  assert.equal(cache.status(), 'redis');
  assert.equal(await cache.setJSON(key, data, 20), true);
  assert.equal(expiries.get(key), 20);
  assert.deepEqual(JSON.parse(values.get(key)), data);
  assert.deepEqual(await cache.getJSON(key), data);
  await cache.deleteKey(key);
  assert.equal(await cache.getJSON(key), undefined);
});

test('cache falls back to in-process storage when Redis is not configured', async () => {
  const cache = createCache({ url: '' });
  const value = { cached: true };
  assert.equal(cache.status(), 'memory');
  assert.equal(await cache.setJSON('test:fallback', value, 10), true);
  assert.deepEqual(await cache.getJSON('test:fallback'), value);
  await cache.deleteKey('test:fallback');
  assert.equal(await cache.getJSON('test:fallback'), undefined);
});
