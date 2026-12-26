process.env.NODE_ENV = 'test';
process.env.MAILPILOT_DB = ':memory:';
process.env.SUPABASE_URL = 'https://accounts.example.test';
process.env.SUPABASE_ANON_KEY = 'test-anon-key';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key';
process.env.ENCRYPTION_KEY = 'test-integration-encryption-key';
process.env.PREFERENCE_SECRET = 'test-integration-preference-secret';
process.env.REDIS_URL = '';
process.env.OTEL_SDK_DISABLED = 'true';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { app, store, backupManager } = require('../server/server');
const { requestObservability, apiRequestTimeout, apiLatencySummary } = require('../server/middleware/observability');

function listen(targetApp) {
  return new Promise(resolve => {
    const server = targetApp.listen(0, '127.0.0.1', () => resolve(server));
  });
}

test('API integration exposes request IDs, latency metrics, and backup health status', async t => {
  const server = await listen(app);
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    store.close();
  });
  const origin = `http://127.0.0.1:${server.address().port}`;

  const configResponse = await fetch(`${origin}/api/config`);
  assert.equal(configResponse.status, 200);
  assert.match(configResponse.headers.get('x-request-id') || '', /^[0-9a-f-]{36}$/i);

  const healthResponse = await fetch(`${origin}/api/health`);
  assert.equal(healthResponse.status, 200);
  const health = await healthResponse.json();
  assert.equal(health.status, 'ok');
  assert.equal(health.backups.state, 'disabled');
  assert.equal(health.telemetry.enabled, false);
  assert.ok(health.latency.requestCount >= 1);
  assert.ok(health.latency.p95Ms >= 0);
  assert.equal(health.latency.warningThresholdMs, 1000);
  assert.ok(apiLatencySummary().requestCount >= 2);
  assert.equal(backupManager.status().enabled, false);
});

test('API timeout returns a bounded 504 and request ID for a slow route', async t => {
  const slowApp = express();
  slowApp.use(requestObservability);
  slowApp.use(apiRequestTimeout(1000));
  slowApp.get('/api/slow', (req, res) => {
    const timer = setTimeout(() => {
      if (!res.writableEnded) res.json({ success: true });
    }, 1300);
    timer.unref();
  });
  const server = await listen(slowApp);
  t.after(() => new Promise(resolve => server.close(resolve)));

  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/slow`);
  assert.equal(response.status, 504);
  assert.match(response.headers.get('x-request-id') || '', /^[0-9a-f-]{36}$/i);
  assert.equal((await response.json()).code, 'API_TIMEOUT');
});
