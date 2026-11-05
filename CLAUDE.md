# nestjs-production-starter

## What this is
A production-ready NestJS API starter with real auth, tenant isolation, tests, CI and an optional MCP module, for teams who want to hand a client a solid API on day one.

## Stack
TypeScript, Node (current LTS), NestJS, Postgres, Drizzle or Prisma (not chosen yet), Keycloak, Docker Compose, Vitest or Jest (not chosen yet), Testcontainers, GitHub Actions, the MCP TypeScript SDK.

## Commands
Not set up yet: step 1 creates them.
- Install: `pnpm install`
- Dev: `pnpm dev`
- Test: `pnpm test`
- Lint and types: `pnpm lint && pnpm typecheck`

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
