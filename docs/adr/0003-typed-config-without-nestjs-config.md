# 0003. A typed config object instead of @nestjs/config

Date: 2026-12-07
Status: accepted

## Context

Configuration must be validated at startup, and the app must crash early when a variable is missing. The usual choice is `@nestjs/config` with a validation function, then `configService.get<string>('DATABASE_URL')` at each call site.

## Decision

One zod schema (`src/config/env.ts`) parses `process.env` in `main.ts` before Nest starts. The parsed, frozen object is passed to `AppModule.forRoot(env)` and injected with `@InjectEnv()`. Locally, `.env` is loaded by the Nest CLI's `--env-file` flag; in containers, the environment comes from the platform.

## Consequences

- Call sites get real types (`env.PORT` is a number), not string keys and casts.
- One less dependency, and zod is already used for request validation and MCP tool inputs.
- Tests pass their own config object; nobody mutates `process.env` between tests.
- No per-module config namespaces. If the schema grows large, split it into several zod objects merged in one place.
