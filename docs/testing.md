# How this starter is tested

Three layers, each answering a different question. Run the first two locally; CI runs all three.

| Layer | Command | Needs | Answers |
| --- | --- | --- | --- |
| Unit | `pnpm test` | Nothing | Does the logic do what it says? Config parsing, token verification, HTTP helpers. |
| Integration | `pnpm test:int` | Docker, or `TEST_DATABASE_URL` | Does the app work against a real Postgres, with row-level security on? |
| Smoke | CI (step 6) | Docker | Does the built image work with the real Keycloak? |

## Unit tests (`src/**/*.spec.ts`)

Fast and dependency-free. The token verifier is the interesting one: it runs against `TestIssuer` (`test/support/oidc-issuer.ts`), a small OpenID provider that serves a discovery document and keys over real HTTP. That covers discovery, key fetching and key rotation without a Keycloak container.

## Integration tests (`test/**/*.int-spec.ts`)

Real Postgres, real HTTP, real row-level security. Only the identity provider is replaced by `TestIssuer`.

- **One Postgres per run.** `test/support/global-setup.ts` starts a Testcontainers Postgres 18 once (or uses `TEST_DATABASE_URL`) and shares its admin URL.
- **One database per test file.** `startTestDatabase()` creates a database, runs the migrations as the owner, and creates a login role in `app_rw` for the app. Files never see each other's data and can run in parallel.
- **RLS is always on.** The app connects with `db.appUrl`, the same kind of role as in production. `db.ownerUrl` is for seeding and for checking what's really in the tables.
- **`startTestApp()`** builds the whole app the way `main.ts` does and gives you clients with tokens: `t.as(await t.issuer.issue(tenantId)).get('/projects')`.

Where to add a test:

- A new rule in a service or repository: next to the others in `projects-and-tasks.int-spec.ts`.
- A new endpoint or status code: `http-api.int-spec.ts`.
- Anything about tenant isolation: `row-level-security.int-spec.ts`, written the way a buggy query would talk to the database.
- A new user-visible flow: extend `two-tenants-journey.int-spec.ts`, or start a new journey if the story is different.

### Using a Postgres you already run

```bash
TEST_DATABASE_URL=postgres://postgres:postgres@localhost:5432/postgres pnpm test:int
```

It must be Postgres 18 (for `uuidv7()`), and the URL must belong to a role that can create databases and roles. Each test file creates and drops its own database and login role.

## Smoke test (CI)

`scripts/smoke.sh`, run by the **smoke** job in `.github/workflows/ci.yml` against `docker compose up`. It fetches real Keycloak tokens for the demo users and calls the API from outside. It's the only test that covers `main.ts`, `migrate.ts`, the Keycloak realm, the Postgres init script and the Dockerfile. Run it locally with `docker compose up -d --build && scripts/smoke.sh`.
