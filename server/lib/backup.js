const crypto = require('node:crypto');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createGzip, createGunzip } = require('node:zlib');
const { createCipheriv, createDecipheriv } = require('node:crypto');
const { pipeline } = require('node:stream/promises');
const { logger } = require('./logger');

const MAGIC = Buffer.from('MPBKUP1');
const IV_BYTES = 12;
const TAG_BYTES = 16;
const DEFAULT_BUCKET = 'mailpilot-backups';
const DEFAULT_PREFIX = 'sqlite';

function getBackupKey(raw = process.env.ENCRYPTION_KEY) {
  if (!raw) throw new Error('Backup encryption key is not configured.');
  return crypto.createHash('sha256').update(raw).digest();
}

async function encryptBackupFile(sourcePath, destinationPath, rawKey = process.env.ENCRYPTION_KEY) {
  const iv = crypto.randomBytes(IV_BYTES);
  const cipher = createCipheriv('aes-256-gcm', getBackupKey(rawKey), iv);
  await fsp.writeFile(destinationPath, Buffer.concat([MAGIC, iv]), { flag: 'wx', mode: 0o600 });
  try {
    await pipeline(
      fs.createReadStream(sourcePath),
      createGzip({ level: 6 }),
      cipher,
      fs.createWriteStream(destinationPath, { flags: 'a', mode: 0o600 })
    );
    await fsp.appendFile(destinationPath, cipher.getAuthTag(), { mode: 0o600 });
    return destinationPath;
  } catch (error) {
    await fsp.rm(destinationPath, { force: true }).catch(() => {});
    throw error;
  }
}

async function decryptBackupFile(sourcePath, destinationPath, rawKey = process.env.ENCRYPTION_KEY) {
  const file = await fsp.open(sourcePath, 'r');
  try {
    const { size } = await file.stat();
    const headerLength = MAGIC.length + IV_BYTES;
    if (size < headerLength + TAG_BYTES) throw new Error('Backup file is truncated.');
    const header = Buffer.alloc(headerLength);
    const tag = Buffer.alloc(TAG_BYTES);
    await file.read(header, 0, header.length, 0);
    await file.read(tag, 0, tag.length, size - TAG_BYTES);
    if (!header.subarray(0, MAGIC.length).equals(MAGIC)) throw new Error('Backup file format is unsupported.');
    const bodyStart = headerLength;
    const bodyEnd = size - TAG_BYTES - 1;
    const decipher = createDecipheriv('aes-256-gcm', getBackupKey(rawKey), header.subarray(MAGIC.length));
    decipher.setAuthTag(tag);
    await pipeline(
      fs.createReadStream(sourcePath, { start: bodyStart, end: bodyEnd }),
      decipher,
      createGunzip(),
      fs.createWriteStream(destinationPath, { flags: 'wx', mode: 0o600 })
    );
    return destinationPath;
  } catch (error) {
    await fsp.rm(destinationPath, { force: true }).catch(() => {});
    throw error;
  } finally {
    await file.close();
  }
}

function cleanBucketName(bucket) {
  const value = String(bucket || DEFAULT_BUCKET).trim();
  if (!/^[a-z0-9][a-z0-9._-]{2,62}$/.test(value)) throw new Error('Backup bucket name is invalid.');
  return value;
}

function storageEndpoint(endpoint = process.env.SUPABASE_URL) {
  if (!endpoint) throw new Error('Supabase URL is required for remote backups.');
  return `${String(endpoint).replace(/\/+$/, '')}/storage/v1`;
}

function authHeaders(extra = {}) {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error('Supabase server key is required for remote backups.');
  return { apikey: key, Authorization: `Bearer ${key}`, ...extra };
}

function encodedObjectPath(objectPath) {
  return String(objectPath).split('/').map(encodeURIComponent).join('/');
}

async function storageRequest(url, options = {}, timeoutMs = 15 * 60 * 1000) {
  const response = await fetch(url, {
    ...options,
    signal: options.signal || AbortSignal.timeout(timeoutMs)
  });
  return response;
}

async function ensurePrivateBucket({ fetchImpl = storageRequest, bucket = process.env.BACKUP_BUCKET || DEFAULT_BUCKET } = {}) {
  const bucketName = cleanBucketName(bucket);
  const base = storageEndpoint();
  const bucketUrl = `${base}/bucket/${encodeURIComponent(bucketName)}`;
  const getBucket = () => fetchImpl(bucketUrl, { headers: authHeaders() });
  let response = await getBucket();
  if (response.ok) {
    const current = await response.json().catch(() => ({}));
    if (current.public === true) throw new Error('Backup bucket must be private.');
    return bucketName;
  }
  if (response.status !== 404) throw new Error(`Could not verify backup bucket (HTTP ${response.status}).`);

  response = await fetchImpl(`${base}/bucket`, {
    method: 'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ id: bucketName, name: bucketName, public: false })
  });
  if (response.ok) return bucketName;
  // Another instance may have created it while this instance was checking.
  if (response.status === 409 || response.status === 400) {
    const currentResponse = await getBucket();
    if (currentResponse.ok) {
      const current = await currentResponse.json().catch(() => ({}));
      if (current.public !== true) return bucketName;
      throw new Error('Backup bucket must be private.');
    }
  }
  throw new Error(`Could not create backup bucket (HTTP ${response.status}).`);
}

async function uploadObject(bucket, objectPath, body, {
  contentType = 'application/octet-stream',
  upsert = false,
  contentLength,
  fetchImpl = storageRequest
} = {}) {
  const base = storageEndpoint();
  const headers = authHeaders({
    'Content-Type': contentType,
    ...(upsert ? { 'x-upsert': 'true' } : {}),
    ...(Number.isSafeInteger(contentLength) ? { 'Content-Length': String(contentLength) } : {})
  });
  const isStream = body && typeof body.pipe === 'function';
  const response = await fetchImpl(`${base}/object/${encodeURIComponent(bucket)}/${encodedObjectPath(objectPath)}`, {
    method: 'POST',
    headers,
    body,
    ...(isStream ? { duplex: 'half' } : {})
  });
  if (!response.ok) throw new Error(`Backup storage upload failed (HTTP ${response.status}).`);
}

async function readBackupManifest(bucket, prefix, fetchImpl = storageRequest) {
  const base = storageEndpoint();
  const manifestPath = `${prefix}/manifest.json`;
  const response = await fetchImpl(`${base}/object/${encodeURIComponent(bucket)}/${encodedObjectPath(manifestPath)}`, {
    headers: authHeaders()
  });
  if (response.status === 404) return { path: manifestPath, files: [] };
  if (response.status === 400) {
    const error = await response.clone().json().catch(() => ({}));
    if (error.code === 'NoSuchKey') return { path: manifestPath, files: [] };
  }
  if (!response.ok) throw new Error(`Backup manifest read failed (HTTP ${response.status}).`);
  const manifest = await response.json();
  return {
    path: manifestPath,
    files: Array.isArray(manifest.files) ? manifest.files.filter(item =>
      item && typeof item.path === 'string' && item.path.startsWith(`${prefix}/backup-`)
    ) : []
  };
}

async function updateBackupManifest(bucket, manifestPath, files, fetchImpl = storageRequest) {
  const base = storageEndpoint();
  await uploadObject(bucket, manifestPath, Buffer.from(JSON.stringify({ version: 1, files })), {
    contentType: 'application/json', upsert: true, fetchImpl
  });
  return base;
}

async function deleteObjects(bucket, paths, fetchImpl = storageRequest) {
  if (!paths.length) return;
  const base = storageEndpoint();
  const response = await fetchImpl(`${base}/object/${encodeURIComponent(bucket)}`, {
    method: 'DELETE',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ prefixes: paths })
  });
  if (!response.ok) throw new Error(`Backup retention cleanup failed (HTTP ${response.status}).`);
}

function createSupabaseBackupUploader({
  bucket = process.env.BACKUP_BUCKET || DEFAULT_BUCKET,
  prefix = process.env.BACKUP_PREFIX || DEFAULT_PREFIX,
  retention = Number(process.env.BACKUP_RETENTION_COUNT) || 30,
  fetchImpl = storageRequest,
  now = () => new Date()
} = {}) {
  const bucketName = cleanBucketName(bucket);
  if (!/^[a-zA-Z0-9/_-]{1,80}$/.test(prefix) || prefix.split('/').some(part => part === '.' || part === '..')) {
    throw new Error('Backup prefix is invalid.');
  }
  let privateBucketVerified = false;

  return async function uploadBackup(artifactPath) {
    if (!privateBucketVerified) {
      await ensurePrivateBucket({ fetchImpl, bucket: bucketName });
      privateBucketVerified = true;
    }
    const createdAt = now().toISOString();
    const stamp = createdAt.replace(/[:.]/g, '-');
    const objectPath = `${prefix}/backup-${stamp}.sqlite.gz.enc`;
    const stat = await fsp.stat(artifactPath);
    const hash = crypto.createHash('sha256');
    for await (const chunk of fs.createReadStream(artifactPath)) hash.update(chunk);
    const sha256 = hash.digest('hex');
    let uploadError;
    for (let attempt = 0; attempt < 3; attempt++) {
      const fileStream = fs.createReadStream(artifactPath);
      try {
        await uploadObject(bucketName, objectPath, fileStream, {
          contentLength: stat.size,
          upsert: true,
          fetchImpl
        });
        uploadError = null;
        break;
      } catch (error) {
        fileStream.destroy();
        uploadError = error;
        if (attempt < 2) await new Promise(resolve => setTimeout(resolve, 300 * (2 ** attempt)));
      }
    }
    if (uploadError) throw uploadError;

    const manifest = await readBackupManifest(bucketName, prefix, fetchImpl);
    const files = [{ path: objectPath, createdAt, bytes: stat.size, sha256 }, ...manifest.files]
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    const keepCount = Math.max(2, Math.min(Number(retention) || 30, 365));
    const kept = files.slice(0, keepCount);
    const removed = files.slice(keepCount).map(file => file.path);
    await updateBackupManifest(bucketName, manifest.path, kept, fetchImpl);
    try { await deleteObjects(bucketName, removed, fetchImpl); }
    catch (error) {
      logger.warn('backup_retention_cleanup_failed', { error_name: error.name || 'Error' });
    }
    return { objectPath, bytes: stat.size, sha256, retainedCount: kept.length };
  };
}

function enabledByEnvironment() {
  if (process.env.BACKUP_ENABLED === 'true') return true;
  if (process.env.BACKUP_ENABLED === 'false') return false;
  return process.env.NODE_ENV === 'production';
}

function backupErrorCode(error) {
  const message = String(error?.message || '').toLowerCase();
  const known = [
    [/backup encryption key is not configured/, 'BACKUP_ENCRYPTION_KEY_MISSING'],
    [/supabase url is required/, 'BACKUP_SUPABASE_URL_MISSING'],
    [/supabase server key is required/, 'BACKUP_SUPABASE_KEY_MISSING'],
    [/could not verify backup bucket/, 'BACKUP_BUCKET_CHECK_FAILED'],
    [/could not create backup bucket/, 'BACKUP_BUCKET_CREATE_FAILED'],
    [/backup bucket must be private/, 'BACKUP_BUCKET_NOT_PRIVATE'],
    [/backup storage upload failed/, 'BACKUP_STORAGE_UPLOAD_FAILED'],
    [/backup manifest read failed/, 'BACKUP_MANIFEST_READ_FAILED'],
    [/backup retention cleanup failed/, 'BACKUP_RETENTION_CLEANUP_FAILED'],
    [/database backup is not available/, 'BACKUP_DATABASE_UNAVAILABLE'],
    [/backup file is truncated|backup file format is unsupported/, 'BACKUP_FILE_INVALID']
  ];
  const match = known.find(([pattern]) => pattern.test(message));
  if (match) return match[1];
  if (typeof error?.code === 'string' && /^[A-Z0-9_]{1,32}$/.test(error.code)) {
    return `BACKUP_${error.code}`;
  }
  return 'BACKUP_FAILED';
}

function createBackupManager({
  store,
  enabled = enabledByEnvironment(),
  upload = createSupabaseBackupUploader(),
  intervalMs = Number(process.env.BACKUP_INTERVAL_MS) || 24 * 60 * 60 * 1000,
  initialDelayMs = Number(process.env.BACKUP_INITIAL_DELAY_MS) || 60_000,
  tempDirectory = os.tmpdir(),
  now = Date.now
} = {}) {
  let interval = null;
  let firstRun = null;
  let retryTimer = null;
  let running = null;
  let schedulerStarted = false;
  const state = {
    enabled: Boolean(enabled),
    provider: 'supabase-storage',
    lastAttemptAt: null,
    lastSuccessAt: null,
    lastErrorAt: null,
    lastErrorCode: null,
    lastBytes: null,
    lastObject: null
  };

  function scheduleRetry() {
    if (!schedulerStarted || retryTimer || !state.enabled) return;
    const configured = Number(process.env.BACKUP_RETRY_MS) || 5 * 60 * 1000;
    const delayMs = Math.max(60_000, Math.min(configured, 60 * 60 * 1000));
    retryTimer = setTimeout(() => {
      retryTimer = null;
      runNow().catch(() => {});
    }, delayMs);
    retryTimer.unref();
  }

  async function runNow() {
    if (!state.enabled) return { skipped: true };
    if (running) return running;
    if (!store || typeof store.backupTo !== 'function') throw new Error('Database backup is not available.');
    running = (async () => {
      state.lastAttemptAt = new Date(now()).toISOString();
      const backupId = crypto.randomUUID();
      const workspace = await fsp.mkdtemp(path.join(tempDirectory, 'mailpilot-backup-'));
      const databasePath = path.join(workspace, 'snapshot.sqlite');
      const artifactPath = path.join(workspace, 'snapshot.sqlite.gz.enc');
      try {
        await store.backupTo(databasePath);
        await fsp.chmod(databasePath, 0o600).catch(() => {});
        await encryptBackupFile(databasePath, artifactPath);
        const uploaded = await upload(artifactPath);
        state.lastSuccessAt = new Date(now()).toISOString();
        state.lastErrorAt = null;
        state.lastErrorCode = null;
        state.lastBytes = uploaded.bytes;
        state.lastObject = uploaded.objectPath;
        logger.info('database_backup_completed', {
          backup_id: backupId,
          storage_path: uploaded.objectPath,
          artifact_bytes: uploaded.bytes,
          retained_count: uploaded.retainedCount
        });
        return uploaded;
      } catch (error) {
        state.lastErrorAt = new Date(now()).toISOString();
        state.lastErrorCode = backupErrorCode(error);
        logger.error('database_backup_failed', {
          backup_id: backupId,
          error_name: error?.name || 'Error',
          error_code: state.lastErrorCode
        });
        scheduleRetry();
        throw error;
      } finally {
        await fsp.rm(workspace, { recursive: true, force: true }).catch(() => {});
      }
    })();
    try { return await running; }
    finally { running = null; }
  }

  function start() {
    if (!state.enabled || interval) return;
    schedulerStarted = true;
    const safeInterval = Math.max(60_000, Math.min(Number(intervalMs) || 24 * 60 * 60 * 1000, 7 * 24 * 60 * 60 * 1000));
    const safeDelay = Math.max(1000, Math.min(Number(initialDelayMs) || 60_000, safeInterval));
    firstRun = setTimeout(() => { runNow().catch(() => {}); }, safeDelay);
    firstRun.unref();
    interval = setInterval(() => { runNow().catch(() => {}); }, safeInterval);
    interval.unref();
    logger.info('database_backup_scheduler_started', { interval_ms: safeInterval, provider: state.provider });
  }

  function stop() {
    schedulerStarted = false;
    if (firstRun) clearTimeout(firstRun);
    if (interval) clearInterval(interval);
    if (retryTimer) clearTimeout(retryTimer);
    firstRun = null;
    interval = null;
    retryTimer = null;
  }

  return {
    start,
    stop,
    runNow,
    waitForIdle: () => running || Promise.resolve(),
    status: () => ({
      ...state,
      state: running ? 'running' : !state.enabled ? 'disabled'
        : state.lastErrorAt && (!state.lastSuccessAt || state.lastErrorAt > state.lastSuccessAt) ? 'error'
          : state.lastSuccessAt ? 'ready' : 'waiting'
    })
  };
}

module.exports = {
  MAGIC,
  getBackupKey,
  encryptBackupFile,
  decryptBackupFile,
  cleanBucketName,
  ensurePrivateBucket,
  createSupabaseBackupUploader,
  createBackupManager,
  enabledByEnvironment
};
