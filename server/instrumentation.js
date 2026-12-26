const path = require('node:path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const { NodeSDK } = require('@opentelemetry/sdk-node');
const { getNodeAutoInstrumentations } = require('@opentelemetry/auto-instrumentations-node');
const { OTLPTraceExporter } = require('@opentelemetry/exporter-trace-otlp-http');
const { OTLPMetricExporter } = require('@opentelemetry/exporter-metrics-otlp-http');
const { PeriodicExportingMetricReader } = require('@opentelemetry/sdk-metrics');
const { logger } = require('./lib/logger');

const endpoint = process.env.OTEL_EXPORTER_OTLP_ENDPOINT || '';
let sdk = null;
let started = false;

if (process.env.OTEL_SDK_DISABLED !== 'true' && endpoint) {
  const metricInterval = Number(process.env.OTEL_METRIC_EXPORT_INTERVAL_MS) || 60000;
  sdk = new NodeSDK({
    serviceName: process.env.OTEL_SERVICE_NAME || 'mailpilot-api',
    traceExporter: new OTLPTraceExporter(),
    metricReaders: [new PeriodicExportingMetricReader({
      exporter: new OTLPMetricExporter(),
      exportIntervalMillis: Math.max(10000, Math.min(metricInterval, 300000))
    })],
    instrumentations: [getNodeAutoInstrumentations({
      '@opentelemetry/instrumentation-undici': {
        requestHook: (span, request) => {
          // Node fetch uses Undici, which also sees signed tokens in URLs.
          try {
            const parsed = new URL(request.path || '/', request.origin);
            span.setAttribute('url.full', `${parsed.origin}${parsed.pathname}`);
            span.setAttribute('url.query', '');
            span.setAttribute('http.target', parsed.pathname);
          } catch { /* keep instrumentation non-blocking */ }
        }
      },
      '@opentelemetry/instrumentation-http': {
        requestHook: (span, request) => {
          // Signed preference links can carry tokens in the query string.
          // Record path-only URLs to keep credentials out of telemetry.
          const incoming = typeof request.url === 'string';
          const requestPath = request.url || request.path;
          if (typeof requestPath !== 'string') return;
          try {
            const host = request.headers?.host || request.host || 'localhost';
            const rawProtocol = request.protocol || request.agent?.protocol || (request.socket?.encrypted ? 'https:' : 'http:');
            const protocol = String(rawProtocol).endsWith(':') ? String(rawProtocol) : `${rawProtocol}:`;
            const parsed = new URL(requestPath, `${protocol}//${host}`);
            if (!incoming) span.setAttribute('url.full', `${parsed.origin}${parsed.pathname}`);
            span.setAttribute('url.query', '');
            span.setAttribute('http.target', parsed.pathname);
          } catch { /* keep instrumentation non-blocking */ }
        }
      },
      '@opentelemetry/instrumentation-fs': { enabled: false },
      '@opentelemetry/instrumentation-dns': { enabled: false },
      '@opentelemetry/instrumentation-net': { enabled: false },
      '@opentelemetry/instrumentation-console': { enabled: false }
    })]
  });
  sdk.start();
  started = true;
  logger.info('opentelemetry_started', { service_name: process.env.OTEL_SERVICE_NAME || 'mailpilot-api' });
}

async function shutdownTelemetry() {
  if (!started || !sdk) return;
  started = false;
  await sdk.shutdown();
}

module.exports = { shutdownTelemetry, telemetryEnabled: () => started };
