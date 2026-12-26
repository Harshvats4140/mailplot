const SERVICE_NAME = process.env.OTEL_SERVICE_NAME || 'mailpilot-api';

function write(level, message, fields = {}) {
  const entry = {
    ...fields,
    timestamp: new Date().toISOString(),
    level,
    service: SERVICE_NAME,
    message: String(message)
  };
  const line = `${JSON.stringify(entry)}\n`;
  (level === 'error' || level === 'fatal' ? process.stderr : process.stdout).write(line);
}

const logger = {
  info: (message, fields) => write('info', message, fields),
  warn: (message, fields) => write('warn', message, fields),
  error: (message, fields) => write('error', message, fields),
  fatal: (message, fields) => write('fatal', message, fields)
};

module.exports = { logger };
