const crypto = require('node:crypto');

const HANDOFF_TTL_MS = 2 * 60 * 1000;

function createOAuthHandoffId() {
  return crypto.randomBytes(32).toString('base64url');
}

function hashOAuthHandoffId(id) {
  if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(id)) return '';
  return crypto.createHash('sha256').update(id).digest('hex');
}

function completeOAuthHandoff(store, provider, userId, handoffId) {
  const idHash = hashOAuthHandoffId(handoffId);
  if (!idHash) return null;
  return store.completeOAuthHandoff(idHash, userId, provider);
}

module.exports = {
  HANDOFF_TTL_MS,
  createOAuthHandoffId,
  hashOAuthHandoffId,
  completeOAuthHandoff
};
