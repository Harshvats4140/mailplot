process.env.NODE_ENV = 'test';
process.env.MAILPILOT_DB = ':memory:';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {
  createIdempotencyMiddleware,
  scopedKey
} = require('../server/middleware/idempotency');
const { createCircuitBreaker, CircuitOpenError } = require('../server/lib/circuitBreaker');
const { cookieHeader, tokenExpiry } = require('../server/routes/session');
const { openStore } = require('../server/store');

function request({ key = 'send-job-key-0001', body = { to: 'a@example.test' }, path = '/send' } = {}) {
  return {
    user: { id: 'user-1' },
    method: 'POST',
    path,
    originalUrl: path,
    body,
    get(name) { return name.toLowerCase() === 'idempotency-key' ? key : undefined; }
  };
}

function response() {
  return {
    statusCode: 200,
    headers: {},
    body: undefined,
    status(value) { this.statusCode = value; return this; },
    set(name, value) { this.headers[name] = value; return this; },
    json(value) { this.body = value; return this; }
  };
}

test('idempotency middleware replays a completed response for the same user, path, key, and body', async () => {
  const middleware = createIdempotencyMiddleware({ required: true, production: false });
  const firstRes = response();
  let firstNext = 0;
  await middleware(request(), firstRes, () => { firstNext++; });
  assert.equal(firstNext, 1);
  firstRes.status(202).json({ success: true, jobId: 'job-1' });
  await new Promise(resolve => setImmediate(resolve));

  const retryRes = response();
  let retryNext = 0;
  await middleware(request(), retryRes, () => { retryNext++; });
  assert.equal(retryNext, 0);
  assert.equal(retryRes.statusCode, 202);
  assert.deepEqual(retryRes.body, { success: true, jobId: 'job-1' });
  assert.equal(retryRes.headers['Idempotency-Replayed'], 'true');
});

test('idempotency middleware rejects key reuse with a different body and concurrent duplicate execution', async () => {
  const middleware = createIdempotencyMiddleware({ required: true, production: false });
  const firstRes = response();
  await middleware(request(), firstRes, () => {});

  const inProgressRes = response();
  await middleware(request(), inProgressRes, () => assert.fail('duplicate should not run'));
  assert.equal(inProgressRes.statusCode, 409);
  assert.equal(inProgressRes.body.code, 'IDEMPOTENCY_IN_PROGRESS');

  const changedRes = response();
  await middleware(request({ body: { to: 'b@example.test' } }), changedRes, () => assert.fail('changed body should not run'));
  assert.equal(changedRes.statusCode, 409);
  assert.equal(changedRes.body.code, 'IDEMPOTENCY_KEY_REUSED');
});

test('send idempotency fails closed when production has no shared store or key', async () => {
  const middleware = createIdempotencyMiddleware({ required: true, production: true, clientProvider: () => null });
  const noKeyRes = response();
  await middleware(request({ key: '' }), noKeyRes, () => assert.fail('missing key should not run'));
  assert.equal(noKeyRes.statusCode, 428);

  const noStoreRes = response();
  await middleware(request(), noStoreRes, () => assert.fail('missing store should not run'));
  assert.equal(noStoreRes.statusCode, 503);
  assert.equal(noStoreRes.body.code, 'IDEMPOTENCY_STORE_UNAVAILABLE');
});

test('production send idempotency uses persistent SQLite without depending on Redis', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'mailpilot-idempotency-'));
  const store = openStore(path.join(directory, 'send.sqlite'));
  try {
    const middleware = createIdempotencyMiddleware({
      required: true,
      production: true,
      persistentStore: store,
      forcePersistentStore: true,
      clientProvider: () => { throw new Error('Redis must not be needed for email sends.'); }
    });
    const firstRes = response();
    let firstNext = 0;
    await middleware(request(), firstRes, () => { firstNext++; });
    assert.equal(firstNext, 1);
    firstRes.status(202).json({ success: true, messageId: 'mail-1' });
    await new Promise(resolve => setImmediate(resolve));

    const retryRes = response();
    let retryNext = 0;
    await middleware(request(), retryRes, () => { retryNext++; });
    assert.equal(retryNext, 0);
    assert.equal(retryRes.statusCode, 202);
    assert.deepEqual(retryRes.body, { success: true, messageId: 'mail-1' });
    assert.equal(retryRes.headers['Idempotency-Replayed'], 'true');
  } finally {
    store.close();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('idempotency scopes are isolated by user, route, and key', () => {
  const original = scopedKey('user-1', 'POST', '/send', 'send-job-key-0001');
  assert.notEqual(original, scopedKey('user-2', 'POST', '/send', 'send-job-key-0001'));
  assert.notEqual(original, scopedKey('user-1', 'POST', '/api/send', 'send-job-key-0001'));
});

test('circuit breaker opens after repeated failures, admits one recovery probe, then closes', async () => {
  let now = 1000;
  const breaker = createCircuitBreaker({ failureThreshold: 2, resetTimeoutMs: 500, now: () => now });
  await assert.rejects(breaker.execute('auth', async () => { throw new Error('offline'); }), /offline/);
  await assert.rejects(breaker.execute('auth', async () => { throw new Error('offline'); }), /offline/);
  assert.equal(breaker.status('auth').state, 'open');
  await assert.rejects(breaker.execute('auth', async () => 'nope'), CircuitOpenError);

  now += 500;
  assert.equal(await breaker.execute('auth', async () => 'ready'), 'ready');
  assert.deepEqual(breaker.status('auth'), { state: 'closed', failures: 0, openedAt: 0 });
});

test('session cookies are HttpOnly and same-site, and JWT expiry is parsed without trusting the value', () => {
  assert.match(cookieHeader('header.payload.signature', 60), /HttpOnly/);
  assert.match(cookieHeader('header.payload.signature', 60), /SameSite=Lax/);
  assert.match(cookieHeader('header.payload.signature', 60), /Path=\//);
  const token = `x.${Buffer.from(JSON.stringify({ exp: 123456 })).toString('base64url')}.y`;
  assert.equal(tokenExpiry(token), 123456);
  assert.equal(tokenExpiry('bad-token'), 0);
});

test('workspace sort input is allowlisted before it enters SQL', () => {
  const store = openStore(':memory:');
  try {
    store.write('owner-1', 'campaign', { createdAt: '2026-01-01T00:00:00.000Z' }, 'camp-1');
    const result = store.itemsPage('owner-1', 'campaign', 10, 0, "createdAt') DESC; DROP TABLE workspace;--", true);
    assert.equal(result.total, 1);
    assert.equal(store.read('owner-1', 'campaign', 'camp-1').createdAt, '2026-01-01T00:00:00.000Z');
  } finally {
    store.close();
  }
});
