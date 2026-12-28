process.env.NODE_ENV = 'test';
process.env.MAILPILOT_DB = ':memory:';
process.env.SUPABASE_URL = 'https://example.supabase.co';
process.env.SUPABASE_ANON_KEY = 'test-anon-key';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key';
process.env.ENCRYPTION_KEY = 'test-backup-key-that-is-long-enough';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { openStore } = require('../server/store');
const {
  createBackupManager,
  createSupabaseBackupUploader,
  encryptBackupFile,
  decryptBackupFile
} = require('../server/lib/backup');

test('encrypted SQLite backup restores a consistent database snapshot', async () => {
  const workspace = await fs.mkdtemp(path.join(os.tmpdir(), 'mailpilot-backup-test-'));
  const databasePath = path.join(workspace, 'source.sqlite');
  const decryptedPath = path.join(workspace, 'restored.sqlite');
  const store = openStore(databasePath);
  store.identify({ id: 'backup-user', email: 'backup@example.test' });

  const manager = createBackupManager({
    store,
    enabled: true,
    tempDirectory: workspace,
    upload: async artifactPath => {
      await decryptBackupFile(artifactPath, decryptedPath);
      const restored = openStore(decryptedPath);
      try {
        const snapshot = restored.overview();
        assert.ok(snapshot.accounts.some(account => account.id === 'backup-user'));
        return { objectPath: 'sqlite/backup-test.sqlite.gz.enc', bytes: (await fs.stat(artifactPath)).size, retainedCount: 1 };
      } finally {
        restored.close();
      }
    }
  });

  try {
    const result = await manager.runNow();
    assert.equal(result.objectPath, 'sqlite/backup-test.sqlite.gz.enc');
    assert.equal(manager.status().state, 'ready');
    assert.ok(manager.status().lastSuccessAt);
  } finally {
    store.close();
    await fs.rm(workspace, { recursive: true, force: true });
  }
});

test('backup health reports a safe failure category without exposing storage details', async () => {
  const workspace = await fs.mkdtemp(path.join(os.tmpdir(), 'mailpilot-backup-error-'));
  const store = openStore(path.join(workspace, 'source.sqlite'));
  const manager = createBackupManager({
    store,
    enabled: true,
    tempDirectory: workspace,
    upload: async () => { throw new Error('Could not create backup bucket (HTTP 403).'); }
  });

  try {
    await assert.rejects(manager.runNow(), /Could not create backup bucket/);
    assert.equal(manager.status().state, 'error');
    assert.equal(manager.status().lastErrorCode, 'BACKUP_BUCKET_CREATE_FAILED');
  } finally {
    store.close();
    await fs.rm(workspace, { recursive: true, force: true });
  }
});

test('encrypted backup authentication rejects tampering and removes partial restore output', async () => {
  const workspace = await fs.mkdtemp(path.join(os.tmpdir(), 'mailpilot-backup-integrity-'));
  const source = path.join(workspace, 'source.txt');
  const encrypted = path.join(workspace, 'source.enc');
  const restored = path.join(workspace, 'restored.txt');
  try {
    await fs.writeFile(source, 'verified backup payload');
    await encryptBackupFile(source, encrypted);
    const bytes = await fs.readFile(encrypted);
    bytes[bytes.length - 1] ^= 0xff;
    await fs.writeFile(encrypted, bytes);
    await assert.rejects(decryptBackupFile(encrypted, restored));
    await assert.rejects(fs.access(restored));
  } finally {
    await fs.rm(workspace, { recursive: true, force: true });
  }
});

test('Supabase uploader creates a private bucket, retries artifact upload, and records a manifest', async () => {
  const workspace = await fs.mkdtemp(path.join(os.tmpdir(), 'mailpilot-backup-upload-'));
  const artifact = path.join(workspace, 'snapshot.sqlite.gz.enc');
  await fs.writeFile(artifact, 'encrypted-artifact');
  let artifactAttempts = 0;
  let bucketConfig;
  let manifest;
  const fetchImpl = async (url, options = {}) => {
    const parsed = new URL(url);
    if (parsed.pathname === '/storage/v1/bucket/mailpilot-backups' && options.method !== 'POST') {
      return new Response('', { status: 404 });
    }
    if (parsed.pathname === '/storage/v1/bucket' && options.method === 'POST') {
      bucketConfig = JSON.parse(options.body);
      return Response.json({ name: bucketConfig.name });
    }
    if (parsed.pathname.endsWith('/sqlite/backup-2026-12-26T00-00-00-000Z.sqlite.gz.enc')) {
      artifactAttempts++;
      if (artifactAttempts === 1) return new Response('', { status: 503 });
      const chunks = [];
      for await (const chunk of options.body) chunks.push(Buffer.from(chunk));
      assert.equal(Buffer.concat(chunks).toString(), 'encrypted-artifact');
      assert.equal(options.headers['x-upsert'], 'true');
      assert.equal(options.headers['Content-Length'], '18');
      return Response.json({ Key: parsed.pathname });
    }
    if (parsed.pathname.endsWith('/sqlite/manifest.json') && options.method !== 'POST') {
      return Response.json({
        statusCode: '404', error: 'not_found', message: 'Object not found', code: 'NoSuchKey'
      }, { status: 400 });
    }
    if (parsed.pathname.endsWith('/sqlite/manifest.json') && options.method === 'POST') {
      manifest = JSON.parse(Buffer.from(options.body).toString());
      assert.equal(options.headers['x-upsert'], 'true');
      return Response.json({ Key: parsed.pathname });
    }
    assert.fail(`Unexpected storage request: ${options.method || 'GET'} ${parsed.pathname}`);
  };

  try {
    const upload = createSupabaseBackupUploader({
      fetchImpl,
      now: () => new Date('2026-12-26T00:00:00.000Z')
    });
    const result = await upload(artifact);
    assert.equal(bucketConfig.public, false);
    assert.equal(artifactAttempts, 2);
    assert.equal(result.retainedCount, 1);
    assert.equal(manifest.version, 1);
    assert.equal(manifest.files[0].path, result.objectPath);
  } finally {
    await fs.rm(workspace, { recursive: true, force: true });
  }
});
