# 0004. Drizzle over Prisma

Date: 2026-12-07
Status: accepted

## Context

We need an ORM or query builder for Postgres. The deciding requirement comes from step 4: row-level security reads the tenant from a transaction-local setting (`set_config('app.tenant_id', ..., true)`), so every tenant query must run inside a transaction on one connection, right after that setting is made. The tool has to make that easy and visible, not hide it.

## Decision

Drizzle ORM (0.45, the stable line; 1.0 is still a release candidate) with drizzle-kit for generating migrations.

- Transactions are plain callbacks on one connection: `db.transaction(async (tx) => { await tx.execute(setTenant); ... })`.
- Migrations are SQL files we can read and edit. RLS policies and grants live in the same folder as the tables.
- The schema is TypeScript, and query results are typed from it without a generate step.

Prisma was the alternative. It can do the same with interactive transactions or a client extension, but the SQL it runs is further from view, and RLS policies would live outside its schema anyway.

## Consequences

- Reviewers see the SQL. Good for a starter whose point is showing the patterns.
- Migrations run with Drizzle's programmatic migrator from a one-shot `migrate` command, not on app boot, so several API replicas never race to migrate.
- Drizzle has fewer guard rails than Prisma: nothing stops a query without a tenant filter. That is what RLS (step 4) is for.
- Watch for Drizzle 1.0: upgrading may change the migration folder format.
