-- Row-level security: the safety net under the repositories' tenant filters.
-- If a query forgets its WHERE tenant_id = ..., Postgres adds it anyway.

-- The API never connects as the owner of these tables: owners (and
-- superusers, and BYPASSRLS roles) skip RLS. It connects as a login role that
-- is a member of app_rw. Whoever provisions the database creates that login
-- role (see docker/postgres/init/); this migration only makes sure the group
-- exists and grants it what the API needs.
DO $$
BEGIN
  CREATE ROLE app_rw NOLOGIN;
EXCEPTION
  -- Already there, or created by a concurrent migration on the same cluster.
  WHEN duplicate_object OR unique_violation THEN NULL;
END
$$;--> statement-breakpoint
GRANT USAGE ON SCHEMA public TO app_rw;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON projects, tasks TO app_rw;--> statement-breakpoint

-- FORCE applies the policies to the table owner too, in case someone points
-- the API at the owner's credentials. (Superusers still bypass RLS, which is
-- why the API also refuses to boot as one: see DatabaseModule.)
ALTER TABLE projects ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE projects FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE tasks ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE tasks FORCE ROW LEVEL SECURITY;--> statement-breakpoint

-- The tenant comes from a transaction-local setting that TenantDatabase.run()
-- sets from the verified token: set_config('app.tenant_id', <uuid>, true).
--
-- nullif(..., '') matters: once a transaction that set the value ends, the
-- session reads it back as '' rather than NULL, and ''::uuid is an error.
-- With nullif, "no tenant" compares as NULL, matches no row, and every query
-- outside run() simply sees nothing.
--
-- USING filters the rows a statement can see (select, update, delete);
-- WITH CHECK rejects rows it tries to write (insert, update) for another
-- tenant.
CREATE POLICY tenant_isolation ON projects
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY tenant_isolation ON tasks
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
