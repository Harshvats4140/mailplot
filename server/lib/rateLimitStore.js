/**
 * Redis rate-limit store disabled intentionally to avoid external connection
 * errors or latency impacting users. express-rate-limit uses its built-in
 * in-process memory store when undefined is returned.
 */
function status() {
  return 'process-local';
}

function createRateLimitStore() {
  return undefined;
}

module.exports = { createRateLimitStore, status };
