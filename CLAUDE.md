# nestjs-production-starter

## What this is
A production-ready NestJS API starter with real auth, tenant isolation, tests, CI and an optional MCP module, for teams who want to hand a client a solid API on day one.

## Stack
TypeScript 6 (ESM), Node 26 LTS, NestJS 12, Postgres 18, Drizzle, Keycloak, Docker Compose, Vitest, oxlint, Testcontainers, GitHub Actions, the MCP TypeScript SDK. Decisions are in docs/adr/.

## Commands
- Install: `pnpm install`
- Dev: `cp .env.example .env`, `docker compose up -d postgres`, then `pnpm dev`
- Everything in containers: `docker compose up --build`
- Test: `pnpm test` (unit, no Docker), `pnpm test:int` (real Postgres via Testcontainers, or set `TEST_DATABASE_URL` to an admin URL of a Postgres 18 you run), `pnpm test:cov` (both, with coverage). See docs/testing.md.
- Integration tests: build the app with `startTestApp()` from `test/support/app.ts`; tokens come from `t.issuer.issue(tenantId)`.
- Migrations: change `src/db/schema.ts`, then `pnpm db:generate --name <what>`; apply with `pnpm db:migrate`
- Lint and types: `pnpm lint && pnpm typecheck`
- Format: `pnpm format` (CI runs `pnpm format:check`)
- A token for a demo user: `scripts/get-token.sh alice` (or `bob`; `carol` has no tenant)
- End-to-end against the running stack: `docker compose up -d --build && scripts/smoke.sh`
- CI (`.github/workflows/ci.yml`) runs checks, integration and smoke on every pull request; actions are pinned to commit SHAs

## Conventions
- ESM: relative imports end in `.js`.
- Logging: inject `PinoLogger` from nestjs-pino and log objects, not strings. A new field holding a secret or personal data goes into `src/logging/redaction.ts` with a test in `src/logging/logging.spec.ts`.
- Tracing is preloaded by `src/telemetry.ts` (`node --import`); don't import it from app code.
- MCP tools (`src/mcp/tools.ts`) only call services and format text. No business rules, no tenant argument: the tenant comes from `extra.authInfo`. New tools need a test in `test/mcp.int-spec.ts` using the SDK client.
- Every route needs a token unless marked `@Public()`. Controllers get the tenant with `@CurrentTenant()`; request schemas are `z.strictObject`.
- Repositories take a `TenantId` as their first argument and run every query inside `TenantDatabase.run(tenantId, tx => ...)`, keeping the explicit `tenant_id` filter too. Services throw domain errors from `src/common/errors.ts`, not HTTP exceptions.
- Every new tenant table needs RLS enabled and forced, a `tenant_isolation` policy and grants to `app_rw`, in a custom migration (`pnpm drizzle-kit generate --custom --name <what>`). Copy `drizzle/0001_row-level-security.sql`.
- The API connects as `app_api` (`DATABASE_URL`); migrations as the owner (`DATABASE_MIGRATION_URL`). Tests use `db.appUrl` for the app and `db.ownerUrl` only for setup.
- Config: add every new variable to `src/config/env.ts` and `.env.example`; inject with `@InjectEnv()`.

## Rules
- Write or update tests before changing behavior.
- Ask before adding any new dependency.
- Never commit secrets; configuration comes from environment variables.
- I am learning: explain non-obvious choices and leave the core logic of each step to me.
- The tenant comes only from the token, never from a request parameter.
- Every query goes through the tenant-scoped repository, and RLS stays enabled in tests.
- MCP tools stay thin: they call existing services and contain no business logic.
- Record each real decision in a short ADR under `docs/adr/`.

## Plan
The current step is in docs/PLAN.md. Work only on that step.
