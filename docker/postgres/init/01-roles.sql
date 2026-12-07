-- Local development only. Postgres runs this once, when the data volume is
-- first created; after changing it, recreate the volume: docker compose down -v
--
-- app_rw:  the group the migrations grant table privileges to.
-- app_api: the API's login. It owns no tables, is not a superuser and has no
--          BYPASSRLS, so row-level security applies to every query it runs.
-- Migrations run as the postgres owner instead (DATABASE_MIGRATION_URL).
CREATE ROLE app_rw NOLOGIN;
CREATE ROLE app_api LOGIN PASSWORD 'app_api' IN ROLE app_rw;
