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

- Picked Drizzle because of step 4, not step 2: RLS needs `set_config` and the queries in one transaction on one connection. Choose the ORM by its hardest future requirement.
- pnpm 12 fails the install when a dependency's install script is neither allowed nor denied. Denied all four (esbuild, protobufjs, ssh2, cpu-features); none needed them. Zero install-time code execution, written down in `pnpm-workspace.yaml`.
- Unique constraints leak across tenants. A global `unique(name)` answers "does any tenant have a project called X?" through the conflict error. Make it `unique(tenant_id, name)`.
- Composite foreign key `(tenant_id, project_id) → projects(tenant_id, id)`: the database itself refuses a task that points at another tenant's project. The test bypasses the service and goes straight to the repository to prove it.
- `date` columns: with `mode: 'string'` you get `'2026-12-31'` back. As `Date` objects they shift by a day depending on the server's time zone.
- Postgres 18 has `uuidv7()` built in: time-ordered ids without an extension.
- Migrations run as a one-shot container before the API (`service_completed_successfully` in Compose), never on app boot, so three replicas starting at once don't race.
- pg's `Pool` emits `error` when an idle client drops. With no listener, Node crashes the process. One line fixes it.
- Another tenant's record is "not found", never "forbidden": a 403 confirms the id exists.
- HTTP endpoints wait for step 3: nothing ships unauthenticated, not even for one commit.

## Step 3: Keycloak and the token guard

- A valid signature only proves *some* key from that identity provider signed the token. The tests that matter have valid signatures: a token for another API (wrong `aud`), from another realm (wrong `iss`), expired, without `sub`. jose checks all of it, but only if you pass `issuer`, `audience` and `algorithms`. Forgetting `audience` is the classic hole: any token from your Keycloak works on every API.
- Algorithms are an allowlist we choose, never what the token header says. The config schema doesn't even accept `none` or `HS256`. The HS256 test signs with the *public* key as the HMAC secret; that's the key-confusion attack.
- Key rotation has a trap: jose refetches the JWKS at most every 30 s (so made-up `kid`s can't flood Keycloak). A brand-new key used within 30 s of the last fetch is rejected. The fix is operational: publish keys before signing with them (Keycloak's passive keys).
- Three failure kinds, three status codes: bad token 401, no tenant 403, identity provider down or misconfigured 503. Answering 401 when Keycloak is down makes every client throw away good tokens.
- The guard is global and `@Public()` is the only exception. Forgetting a decorator fails closed.
- Keycloak in Docker: the browser sees `localhost:8080`, the API container sees `keycloak:8080`, and the token's `iss` can only be one of them. `KC_HOSTNAME` pins the issuer; `KC_HOSTNAME_BACKCHANNEL_DYNAMIC` lets the API fetch keys at the internal address; the API gets `OIDC_DISCOVERY_URL` for that and keeps the strict issuer check.
- Realm import traps: defining `clientScopes` in the import replaces Keycloak's defaults, including `basic`, which carries `sub` since KC 25. Put mappers on the client instead. And since KC 24 the user profile is declarative: a custom attribute like `tenant_id` must be declared, and it must be admin-only, or users can edit their own tenant in the account console.
- No Docker on my machine: I verified the Keycloak realm with a throwaway GitHub Actions run on a scratch branch. It worked first time. CI as a remote Docker host is a fine trick when you're stuck.
- `z.strictObject` for request bodies: a client sending `tenantId` gets a 400 instead of having it silently dropped. Loud beats silent when the field is security-relevant.

## Step 4: Tenant isolation with row-level security

- RLS doesn't apply to the table owner, superusers or `BYPASSRLS` roles. Most "RLS doesn't work" stories are an app connecting as the owner. The API now has its own role, migrations keep the owner, and the API refuses to boot as a role that bypasses RLS. A test proves the refusal.
- `set_config('app.tenant_id', id, true)`: the `true` (transaction-local) is the one argument that separates isolation from a leak. With `false` the setting stays on the pooled connection, and the next request on that connection, for any tenant, runs as the previous one. Verified both by hand before writing the policy.
- After a transaction-local setting ends, `current_setting(..., true)` returns `''`, not `NULL`. `''::uuid` throws. `nullif(..., '')` turns "no tenant" into NULL, so a query outside a tenant transaction sees zero rows instead of erroring.
- `FORCE ROW LEVEL SECURITY` makes policies apply to the owner too. Superusers still skip it, hence the boot check.
- Mutation test: deleted the `WHERE tenant_id = ...` from `ProjectsRepository.list()` and the cross-tenant HTTP test still passed. That's the safety net doing its job, and the test to show in a talk.
- Tests talk to the database like a buggy repository would: no WHERE clause, another tenant's id in an insert, an update by exact id, no tenant at all, a pooled connection reused after a transaction.
- ESM + Nest: `DatabaseModule` declares `TenantDatabase`, and `TenantDatabase` needed the tokens defined in `DatabaseModule`. That's an import cycle, where one side's binding is undefined while decorators run. Moving the tokens to their own file removes it.
- Commit hygiene: my first split of this step left a commit that didn't type-check (moved the tokens, forgot the importers). Caught by running types and tests on every commit before pushing.
- Docker init scripts run only when the volume is created. Anyone with a volume from earlier steps needs `docker compose down -v` once. Put that in the README, not in a Slack thread.

## Step 5: Integration tests

- Starting Postgres is the slow part. One container per test file meant three containers, soon ten. A Vitest `globalSetup` starts one per run and passes its URL with `provide`/`inject`; each file still gets its own database and login role. Same isolation, one container.
- Fake only the dependency you must. The integration tests replace Keycloak (with a tiny issuer that serves real discovery and JWKS over HTTP) and nothing else. Postgres, RLS, the role the API connects as, HTTP and validation are all real.
- The journey test reads like a script: each step depends on the last. It's the one test to read first to see what the API does. Focused edge cases stay in their own files.
- End a journey by checking the ground truth beneath the API: as the owner, every row belongs to the tenant that wrote it.
- Without Docker, Testcontainers throws a long "no container runtime" error. Catching it and saying "start Docker or set TEST_DATABASE_URL" saves every new contributor ten minutes.
- `TEST_DATABASE_URL` started as a workaround for my machine (no Docker) and turned into a feature: faster local runs against a Postgres you already have.
- Coverage is about 94% of lines without chasing it. The uncovered parts are `main.ts` and `migrate.ts`, which only the Docker smoke test exercises.

## Step 6: CI pipeline

- Three parallel jobs instead of one long one: checks (30 s) fail fast, integration (45 s) runs Testcontainers, smoke (about 2 min, mostly Keycloak booting) runs the real stack. Wall time is the slowest job, not the sum.
- The smoke test is the only thing that exercises the Dockerfile, `main.ts`, `migrate.ts`, the init script and the Keycloak realm together. It's the test that protects the README's quick start.
- Build the image once with `docker/build-push-action` (`load: true`, GHA cache) and start Compose with `--no-build`. Otherwise Compose builds again, without the cache.
- `on: pull_request` without a branch filter: stacked pull requests (base = the previous step) get CI too. A `branches: [main]` filter would have silently skipped them.
- Pin actions to commit SHAs. Tags can be moved; the March 2025 tj-actions incident did exactly that to thousands of repos. Dependabot's `github-actions` ecosystem keeps the pins fresh.
- `permissions: contents: read` at the top. A workflow that runs PR code shouldn't hold a write token.
- Required checks need branch protection, which GitHub's free plan only offers on public repos. Noted in the PR with the exact `gh api` call for later.
- It went green on the first run. That's mostly because the Keycloak realm had already been tried on a scratch branch in step 3; CI was confirming, not discovering.

## Step 7: Logs and traces

- OpenTelemetry + ESM is where the guides run out. Instrumentations patch `require()`; ESM imports bypass it, so you need a loader hook. The docs say `--experimental-loader` or `module.register()`, and Node 26 prints a deprecation for `module.register()` (DEP0205). `import-in-the-middle/register-hooks.mjs` uses `module.registerHooks()`, in-thread. Found it by reading the package's README in `node_modules`, not the OpenTelemetry docs.
- Check the instrumentation's supported versions. `instrumentation-nestjs-core` says `@nestjs/core <12`: it would have loaded, patched nothing and said nothing. Dropped it; route-named Express spans do the job.
- The leak I didn't expect: logs were clean, but the HTTP span's `url.query` attribute held `access_token=SECRET123`. Redaction has to cover every sink, not just the logger. Same `redactUrl()` now runs in a `requestHook`.
- `PgInstrumentation` with `enhancedDatabaseReporting: false`: SQL text with `$1` placeholders, never the values. Otherwise every tenant id and every piece of user input lands in the tracing backend.
- Correlation ids from callers are input. Reuse `X-Request-Id` only if it's short and plain; otherwise a client can put a newline and a fake JSON line into your logs.
- `customProps` in pino-http runs when the response finishes, after the guard, so the request line can carry `tenant_id` and `user_id`. "Which tenant hit this 500?" is the first question in every incident.
- `bufferLogs: true` + `app.useLogger(...)`: Nest's own startup lines are JSON too. One format means one parser.
- Verified on the running app with `OTEL_TRACES_EXPORTER=console` before touching Compose: spans for the request, Express middleware and each SQL statement; flushed on SIGTERM.
- Nest 12's template wires a hosted observability SaaS by default. For a client starter, open standards: any OTLP backend by changing one variable.

## Step 8: MCP module

- The tenant reaches a tool through the transport, never through the model: the guard verifies the token, the controller sets `req.auth`, the SDK passes it to tool handlers as `extra.authInfo`. A test lists every tool's input schema and asserts the word "tenant" isn't in any of them.
- Three tools from three questions ("what's open?", "add this", "I finished that"), not one per endpoint. `find_tasks` also lists projects with no matching tasks, otherwise a model can't get the id of an empty project to add the first task to it.
- "Thin" got tested straight away: "open tasks" means todo + in_progress, a domain rule. It went into the domain (`OPEN_TASK_STATUSES` and a multi-status filter in the repository) instead of a `.filter()` in the tool.
- Tool descriptions say when to call the tool and what to call first ("needs the project's id: call find_tasks first"). That sentence decides whether a model chains the tools or guesses an id.
- Tool errors: "Project not found" is useful to a model. A Postgres error message is a leak. Domain errors pass through, everything else becomes "something went wrong".
- Stateless Streamable HTTP with JSON responses: a new server per POST, no sessions, any replica answers. `GET /mcp` is a 405.
- `createMcpExpressApp()` in the SDK adds DNS-rebinding protection. Mounting the transport inside Nest drops it silently. The spec requires an Origin check, so it's back as an allowlist.
- Discovery is the part that makes "point Claude at the URL" work: 401 with `resource_metadata`, an RFC 9728 document naming Keycloak. The last mile (client registration, RFC 8707 audience) is Keycloak configuration, written down in docs/mcp.md rather than pretended away.
- Step 7's tracing fix was found while writing this step: CI's smoke job failed because the OpenTelemetry SDK exported metrics and logs to a traces-only Jaeger. A stub OTLP server printing request paths found it in one run.

## Launch

- The quick start should need nothing but Docker, curl and bash. The token script used Node to parse JSON; `sed` does it, because a JWT never contains a quote.
- `X-Powered-By: Express` was in every response until the launch review. Moved the HTTP settings into one `configureApp()` that `main.ts` and the test harness both call, so a test now catches it coming back.
- Stacked pull requests: each step's branch starts from the previous one, and each PR targets the previous branch. Fixing step 7 after step 8 existed meant rebasing step 8 and force-pushing it. Merge them in order, with merge commits.
