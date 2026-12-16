# nestjs-production-starter

## What this is
A production-ready NestJS API starter with real auth, tenant isolation, tests, CI and an optional MCP module, for teams who want to hand a client a solid API on day one.

## Stack
TypeScript 6 (ESM), Node 26 LTS, NestJS 12, Postgres 18, Drizzle or Prisma (not chosen yet), Keycloak, Docker Compose, Vitest, oxlint, Testcontainers, GitHub Actions, the MCP TypeScript SDK. Decisions are in docs/adr/.

## Commands
- Install: `pnpm install`
- Dev: `cp .env.example .env`, `docker compose up -d postgres`, then `pnpm dev`
- Everything in containers: `docker compose up --build`
- Test: `pnpm test`
- Lint and types: `pnpm lint && pnpm typecheck`
- Format: `pnpm format` (CI runs `pnpm format:check`)

## Conventions
- ESM: relative imports end in `.js`.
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
