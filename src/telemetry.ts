/**
 * OpenTelemetry tracing, loaded before the app: `node --import ./dist/telemetry.js dist/main.js`.
 *
 * It has to run first. Instrumentations work by patching modules (http,
 * express, pg, pino) as they are loaded; anything imported before this file
 * runs is never traced.
 *
 * Off unless OTEL_EXPORTER_OTLP_ENDPOINT (or OTEL_TRACES_EXPORTER) is set, so
 * local runs and tests stay quiet. Everything else follows the standard OTEL_* variables
 * (OTEL_SERVICE_NAME, OTEL_TRACES_SAMPLER, ...).
 */
import {
  register,
  supportsSyncHooks,
} from 'import-in-the-middle/register-hooks.mjs';
import { redactUrl } from './logging/redaction.js';

// An endpoint to export to, or an explicit exporter (OTEL_TRACES_EXPORTER=console
// prints spans to stdout, handy to check what gets traced).
const configured =
  !!process.env.OTEL_EXPORTER_OTLP_ENDPOINT ||
  !!process.env.OTEL_TRACES_EXPORTER;
const disabled = process.env.OTEL_SDK_DISABLED === 'true';

if (configured && !disabled) {
  // This app is ESM, and ESM imports don't go through require(), which is
  // what instrumentations patch by default. import-in-the-middle hooks the
  // ESM loader. registerHooks() runs it in-thread; module.register() and
  // --experimental-loader, which most guides still show, are deprecated on
  // Node 26.
  if (!supportsSyncHooks()) {
    throw new Error('Tracing needs Node.js 26 or later (module.registerHooks)');
  }
  register({
    include: ['express', 'pg', 'pg-pool', 'pino', /^(node:)?https?$/],
  });

  const [
    { startNodeSdk },
    { HttpInstrumentation },
    { ExpressInstrumentation },
    { PgInstrumentation },
    { PinoInstrumentation },
  ] = await Promise.all([
    import('@opentelemetry/sdk-node'),
    import('@opentelemetry/instrumentation-http'),
    import('@opentelemetry/instrumentation-express'),
    import('@opentelemetry/instrumentation-pg'),
    import('@opentelemetry/instrumentation-pino'),
  ]);

  const sdk = startNodeSdk({
    resourceAttributes: {
      'service.name':
        process.env.OTEL_SERVICE_NAME ?? 'nestjs-production-starter',
      'service.version': process.env.npm_package_version ?? 'unknown',
    },
    // Traces only. Left to its defaults the SDK also exports metrics and
    // logs over OTLP, which a traces-only backend such as Jaeger answers with
    // 404, and logs already go to stdout as JSON.
    metricReaders: [],
    logRecordProcessors: [],
    instrumentations: [
      new HttpInstrumentation({
        // Probes would be most of the traces and tell us nothing.
        ignoreIncomingRequestHook: (request) =>
          request.url?.startsWith('/health') ?? false,
        // Spans record the raw query string as url.query. Mask the same
        // secrets the logs mask, or a token sent in a URL ends up in the
        // tracing backend even though the logs are clean.
        requestHook: (span, request) => {
          if (!('url' in request) || typeof request.url !== 'string') return;
          const query = redactUrl(request.url)?.split('?')[1];
          if (query) span.setAttribute('url.query', query);
        },
      }),
      new ExpressInstrumentation(),
      // Spans carry the SQL text with placeholders, never the parameter
      // values: tenant ids and user input stay out of the tracing backend.
      new PgInstrumentation({ enhancedDatabaseReporting: false }),
      // Adds trace_id and span_id to every log line, so a log line leads to
      // its trace and back. Log lines stay on stdout: not copied into OTLP.
      new PinoInstrumentation({ disableLogSending: true }),
    ],
  });

  // Flush buffered spans before the process exits. Nest's shutdown hooks
  // handle SIGTERM for the app; this runs after the event loop drains.
  process.once('beforeExit', () => {
    void sdk.shutdown();
  });
}
