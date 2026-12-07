# Logs and traces

## Logs

Structured JSON on stdout, one line per request, written by [pino](https://getpino.io) through `nestjs-pino`. Configuration: `src/logging/logging.ts`.

```json
{"level":30,"req":{"id":"req-42","method":"GET","url":"/projects?access_token=[redacted]","headers":{"authorization":"[redacted]"}},"res":{"statusCode":200},"responseTime":12,"tenant_id":"1111…","user_id":"8601…","trace_id":"67cf…","span_id":"0422…","msg":"request completed"}
```

- **Request id**: the `X-Request-Id` header is reused when it is a short, plain id and generated otherwise, then echoed on the response. Ask users to quote it in bug reports.
- **Who**: `tenant_id` and `user_id` (the token's `sub`) on every authenticated request.
- **Trace link**: `trace_id` and `span_id` when tracing is on, to jump from a log line to its trace.
- **Levels**: 5xx and errors at `error`, 4xx at `warn`, the rest at `info`. Set `LOG_LEVEL`.
- **Locally**: `NODE_ENV=development` prints readable lines with pino-pretty.
- **Not logged**: health probes, request bodies, and anything in `src/logging/redaction.ts`.

### The redaction rule

`REDACTED_PATHS` lists what pino replaces with `[redacted]`: credential headers (`authorization`, `cookie`, `proxy-authorization`, `x-api-key`, `set-cookie`) and secret-looking fields (`password`, `token`, `access_token`, `client_secret`, …) at any of the first three levels of anything logged. `redactUrl()` masks the same kinds of values in query strings.

When you add a field that holds a secret or personal data, add it there and to `src/logging/logging.spec.ts`. Redaction by field name is a safety net, not permission: don't log secrets in the first place.

## Traces

OpenTelemetry, exported over OTLP/HTTP. Off unless `OTEL_EXPORTER_OTLP_ENDPOINT` is set.

```bash
docker compose up -d --build                     # includes Jaeger
scripts/smoke.sh                                 # makes some traffic
open http://localhost:16686                      # service: nestjs-production-starter
```

What you get: a span per HTTP request named by route (`GET /projects/:projectId/tasks`), Express middleware spans, and a span per SQL statement (`set_config`, then the query) inside the request's transaction.

### How it's loaded

`src/telemetry.ts` must run before the app imports `express`, `pg` or `pino`, so it's preloaded: `node --import ./dist/telemetry.js dist/main.js` (the Dockerfile and `pnpm start` do this).

This app is ESM. ESM imports don't go through `require()`, which instrumentations patch by default, so the ESM loader has to be hooked too. Most guides show `--experimental-loader=@opentelemetry/instrumentation/hook.mjs` or `module.register()`; both are deprecated on Node 26. This starter uses `import-in-the-middle/register-hooks.mjs`, which uses `module.registerHooks()` and runs in-thread.

### What spans never contain

- SQL parameter values: `PgInstrumentation` runs with `enhancedDatabaseReporting: false`, so spans carry `select … where tenant_id = $1`, not the tenant id or user input.
- Secrets in query strings: `url.query` is rewritten with the same `redactUrl()` as the logs.
- Health probes: ignored.

### Configuration

Standard OpenTelemetry variables: `OTEL_EXPORTER_OTLP_ENDPOINT`, `OTEL_SERVICE_NAME`, `OTEL_TRACES_SAMPLER` (for example `parentbased_traceidratio` with `OTEL_TRACES_SAMPLER_ARG=0.1` in production), `OTEL_SDK_DISABLED=true` to switch it off. `OTEL_TRACES_EXPORTER=console` prints spans to stdout.

There's no NestJS-specific instrumentation: `@opentelemetry/instrumentation-nestjs-core` doesn't support Nest 12 yet. Route-named Express spans cover the same ground.
