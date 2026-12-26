const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const http = require('node:http');
const { once } = require('node:events');
const { brotliDecompressSync } = require('node:zlib');
const { brotli, acceptsBrotli } = require('../server/lib/brotli');
const { getPage, pageArray } = require('../server/lib/pagination');
const { openStore } = require('../server/store');
const { createScheduleRouter } = require('../server/routes/schedule');

let server;
let address;
let pageStore;
before(async () => {
  const app = express();
  pageStore = openStore(':memory:');
  for (let i = 0; i < 120; i++) {
    const id = `schedule_${String(i).padStart(3, '0')}`;
    pageStore.write('paging-owner', 'schedule', { subject: `Schedule ${i}`, sendAt: new Date(Date.UTC(2026, 0, i + 1)).toISOString(), status: 'scheduled' }, id);
  }
  app.use(brotli);
  app.use(createScheduleRouter(pageStore, (req, _res, next) => {
    req.user = { id: 'paging-owner', email: 'owner@example.test' };
    next();
  }, false));
  app.get('/payload', (_req, res) => res.json({ success: true, text: 'MailPilot API '.repeat(200) }));
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  address = server.address();
});
after(() => { server.close(); pageStore.close(); });

test('pagination clamps page size and returns stable page metadata', () => {
  const page = getPage({ query: { limit: '900', offset: '2' } });
  assert.deepEqual(page, { limit: 500, offset: 2 });
  assert.deepEqual(pageArray(['a', 'b', 'c', 'd'], page), {
    data: ['c', 'd'],
    pagination: { total: 4, limit: 500, offset: 2, hasMore: false, nextOffset: null }
  });
});

test('workspace list pages are selected in SQLite with total counts', () => {
  const store = openStore(':memory:');
  try {
    store.write('owner', 'schedule', { subject: 'First', sendAt: '2026-01-01' }, 'first');
    store.write('owner', 'schedule', { subject: 'Second', sendAt: '2026-01-02' }, 'second');
    store.write('other', 'schedule', { subject: 'Private', sendAt: '2026-01-03' }, 'private');
    const page = store.itemsPage('owner', 'schedule', 1, 1, 'sendAt', false);
    assert.equal(page.total, 2);
    assert.equal(page.data[0].id, 'second');
  } finally {
    store.close();
  }
});

test('schedule API applies limit and offset and returns pagination metadata', async () => {
  const response = await fetch(`http://127.0.0.1:${address.port}/api/schedules?limit=25&offset=50`);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.data.length, 25);
  assert.equal(body.data[0].id, 'schedule_050');
  assert.deepEqual(body.pagination, { total: 120, limit: 25, offset: 50, hasMore: true, nextOffset: 75 });
});

test('Brotli is negotiated and responses decompress to the original JSON', async () => {
  const raw = await new Promise((resolve, reject) => {
    http.get({ hostname: '127.0.0.1', port: address.port, path: '/payload', headers: { 'Accept-Encoding': 'gzip, br' } }, response => {
      const chunks = [];
      response.on('data', chunk => chunks.push(chunk));
      response.on('end', () => resolve({ headers: response.headers, body: Buffer.concat(chunks) }));
    }).on('error', reject);
  });
  assert.equal(raw.headers['content-encoding'], 'br');
  assert.match(raw.headers.vary, /accept-encoding/i);
  const payload = JSON.parse(brotliDecompressSync(raw.body).toString('utf8'));
  assert.equal(payload.success, true);
  assert.equal(payload.text, 'MailPilot API '.repeat(200));
});

test('explicit q=0 disables Brotli even if a wildcard is enabled', () => {
  assert.equal(acceptsBrotli('gzip, br;q=0'), false);
  assert.equal(acceptsBrotli('gzip, *;q=0.8'), true);
  assert.equal(acceptsBrotli('gzip'), false);
});
