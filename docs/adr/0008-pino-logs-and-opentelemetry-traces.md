# 0008. pino for logs, OpenTelemetry for traces, one redaction rule for both

Date: 2026-12-07
Status: accepted

## Context

An API you hand to a client must answer "what happened to request X?" without anyone attaching a debugger, and must not leak tokens or personal data into log and tracing backends that more people can read than the database. The app is ESM on Node 26, which most OpenTelemetry guides don't cover.

## Decision

- **Logs**: pino via `nestjs-pino`, JSON to stdout, one line per request with a request id, the tenant and user, and the trace id. Shipping logs is the platform's job.
- **Traces**: the OpenTelemetry Node SDK (`startNodeSdk`) with the http, express, pg and pino instrumentations, exported over OTLP/HTTP to any backend (Jaeger locally). Off unless an endpoint is configured.
- **ESM**: instrumentation is preloaded with `node --import`, and the ESM loader is hooked with `import-in-the-middle/register-hooks.mjs` (`module.registerHooks()`), not the deprecated `--experimental-loader` or `module.register()`.
- **One redaction rule** (`src/logging/redaction.ts`) for log fields, logged URLs and the `url.query` span attribute. SQL spans never include parameter values.
- **No vendor SDK**: Nest 12's template wires a hosted observability service; we keep to open standards so the client picks the backend.

## Consequences

- Any OTLP backend works (Jaeger, Grafana Tempo, Honeycomb, Datadog…) by changing one variable.
- Tracing needs Node 26 (or a version with working `registerHooks`); `telemetry.ts` refuses to start tracing otherwise.
- No NestJS-level spans until `@opentelemetry/instrumentation-nestjs-core` supports Nest 12. Route-named Express spans cover the same ground.
- Redaction by name only catches what has a recognisable name. Reviews should still reject code that logs secrets.
