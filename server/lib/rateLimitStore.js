const { RedisStore } = require('rate-limit-redis');
const { redisClient, isRedisConfigured } = require('./cache');

/**
 * Use shared counters when Redis is configured. The express-rate-limit default
 * in-memory store remains useful for local development, but is per process.
 */
function createRateLimitStore(prefix) {
  const client = redisClient();
  if (!isRedisConfigured() || !client) return undefined;
  return new RedisStore({
    prefix: `mailpilot:ratelimit:${prefix}:`,
    sendCommand: (...args) => {
      if (!client.isReady) throw new Error('Shared rate limit store is unavailable.');
      return client.sendCommand(args);
    }
  });
}

module.exports = { createRateLimitStore };
