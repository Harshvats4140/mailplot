const { Agent, setGlobalDispatcher } = require('undici');
const { logger } = require('./logger');

let sharedAgent;

function boundedInteger(name, fallback, min, max) {
  const value = Number(process.env[name]);
  return Number.isSafeInteger(value) && value >= min && value <= max ? value : fallback;
}

function configureHttpPool() {
  if (sharedAgent) return sharedAgent;
  sharedAgent = new Agent({
    connections: boundedInteger('HTTP_POOL_MAX_CONNECTIONS', 32, 1, 128),
    keepAliveTimeout: boundedInteger('HTTP_POOL_KEEPALIVE_MS', 10000, 1000, 120000),
    keepAliveMaxTimeout: boundedInteger('HTTP_POOL_MAX_KEEPALIVE_MS', 60000, 1000, 300000),
    connect: { timeout: boundedInteger('HTTP_POOL_CONNECT_TIMEOUT_MS', 10000, 1000, 60000) }
  });
  sharedAgent.on('error', error => logger.warn('outbound_http_pool_error', {
    error_name: error?.name || 'Error',
    error_code: error?.code
  }));
  setGlobalDispatcher(sharedAgent);
  return sharedAgent;
}

async function closeHttpPool() {
  if (!sharedAgent) return;
  const agent = sharedAgent;
  sharedAgent = null;
  await agent.close();
}

module.exports = { configureHttpPool, closeHttpPool };
