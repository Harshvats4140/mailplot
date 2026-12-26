const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const { decryptBackupFile } = require('../server/lib/backup');

async function main() {
  const [backupPathRaw, targetPathRaw] = process.argv.slice(2);
  if (!backupPathRaw || !targetPathRaw) {
    throw new Error('Usage: npm run restore:sqlite -- <backup.sqlite.gz.enc> <new-target.sqlite>');
  }
  if (!process.env.ENCRYPTION_KEY) throw new Error('Set ENCRYPTION_KEY to decrypt this backup.');
  const backupPath = path.resolve(backupPathRaw);
  const targetPath = path.resolve(targetPathRaw);
  try {
    await fs.access(targetPath);
    throw new Error('Restore target already exists; choose a new file path.');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  await fs.mkdir(path.dirname(targetPath), { recursive: true, mode: 0o700 });
  const tempPath = path.join(path.dirname(targetPath), `.${path.basename(targetPath)}.${crypto.randomUUID()}.restore`);
  try {
    await decryptBackupFile(backupPath, tempPath);
    await fs.rename(tempPath, targetPath);
    await fs.chmod(targetPath, 0o600);
    process.stdout.write(`Restored verified SQLite backup to ${targetPath}\n`);
  } catch (error) {
    await fs.rm(tempPath, { force: true }).catch(() => {});
    throw error;
  }
}

main().catch(error => {
  process.stderr.write(`${error.message}\n`);
  process.exitCode = 1;
});
