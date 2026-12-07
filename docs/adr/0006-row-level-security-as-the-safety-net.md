# 0006. Row-level security as the safety net under tenant filters

Date: 2026-12-07
Status: accepted

## Context

All tenants share one database and one schema. Every repository query filters on `tenant_id`, but that relies on every developer remembering, in every query, forever. One forgotten `WHERE` leaks every tenant's data. We want the database to enforce isolation too, without a schema or database per tenant.

## Decision

Postgres row-level security on every tenant table, as a second, independent layer:

- **Policies** compare `tenant_id` with `nullif(current_setting('app.tenant_id', true), '')::uuid`, for reads (`USING`) and writes (`WITH CHECK`). RLS is enabled and forced.
- **The tenant reaches Postgres per transaction**: `TenantDatabase.run()` calls `set_config('app.tenant_id', <tenant from the token>, true)` at the start of a transaction. The setting dies with the transaction, so a pooled connection can't carry it into another tenant's request.
- **Separate roles**: migrations run as the table owner (`DATABASE_MIGRATION_URL`). The API connects as a login role in the `app_rw` group, which owns nothing and can't bypass RLS. The API refuses to boot as a superuser or `BYPASSRLS` role.
- **Explicit filters stay** in every repository query. Both layers must fail for a leak.

Rejected: schema-per-tenant or database-per-tenant (much heavier to migrate and operate at this size), and RLS alone without explicit filters (a policy mistake would then be the only line of defence).

## Consequences

- A query without a tenant sees nothing, and a write for another tenant is an error. Bugs fail closed.
- Every tenant query runs in a transaction, which costs one extra round trip (`set_config`). Measure before worrying.
- Connection poolers in transaction mode (PgBouncer) are fine, because the setting is transaction-local. Session-level `SET` would not be.
- Tests run with RLS on: the harness connects as an `app_rw` member, never as the owner.
- Cross-tenant jobs (reports, admin tools) need a separate, audited role with `BYPASSRLS`. Never give it to the API.
- Provisioning a database now includes creating the API's login role (`docker/postgres/init/01-roles.sql` shows how).
