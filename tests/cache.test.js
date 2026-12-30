const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createCache, memberKey } = require('../server/lib/cache');

test('in-process cache stores owner-scoped JSON and deletes it cleanly', async () => {
  const cache = createCache();
  const key = memberKey('user-123', 'self');
  const data = { success: true, data: [{ email: 'reader@example.test' }] };

  assert.equal(cache.status(), 'memory');
  assert.equal(cache.isRedisConfigured(), false);
  assert.equal(cache.redisClient(), null);
  assert.equal(await cache.setJSON(key, data, 20), true);
  assert.deepEqual(await cache.getJSON(key), data);
  await cache.deleteKey(key);
  assert.equal(await cache.getJSON(key), undefined);
});

test('in-process cache expires entries past their TTL', async () => {
  const cache = createCache();
  const value = { cached: true };
  assert.equal(await cache.setJSON('test:expiry', value, -1), true);
  assert.equal(await cache.getJSON('test:expiry'), undefined);
  await cache.close();
});
