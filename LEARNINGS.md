# Learnings: nestjs-production-starter

A few lines per step: what you expected, what actually happened, what you would explain to someone else. It becomes the first draft of the blog post, so learning and content come from the same notes.

## Step 1: Skeleton

- Expected the CommonJS + Jest + ESLint setup from every tutorial. `nest new` on Nest 12 generates ESM, Vitest and oxlint. Started from what the framework generates today, not from blog posts.
- npm's `latest` TypeScript is 7 (the Go compiler). Nest CLI 12 pins `~6.0`. Pinned TS 6 and told Dependabot to ignore TS majors, with an ADR saying when to lift it.
- Vitest no longer needs `unplugin-swc` for Nest: Vite 8's oxc transform emits decorator metadata. Old guides add a plugin you don't need.
- Config: parse `process.env` once in `main.ts`, before Nest exists. A missing variable becomes one readable error and exit code 1, not a stack trace from inside DI. zod's messages don't include the input value, and a test locks that in so a crash log can't print a database password.
- Zod's custom `error` replaces the "required" message too. Branch on `issue.input === undefined` to keep "is required" separate from "wrong format".
- Liveness checks nothing but the process. A liveness probe that pings Postgres restarts every API pod during a database blip.
- Node 25+ dropped Corepack, so the Dockerfile installs pnpm itself.
- `postgres:18` images moved PGDATA. The volume now mounts `/var/lib/postgresql`, not `/var/lib/postgresql/data`.

## Step 2: Sample domain and migrations

## Step 3: Keycloak and the token guard

## Step 4: Tenant isolation with row-level security

## Step 5: Integration tests

## Step 6: CI pipeline

## Step 7: Logs and traces

## Step 8: MCP module
