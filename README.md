# nestjs-production-starter

[![CI](https://github.com/O-Square/nestjs-production-starter/actions/workflows/ci.yml/badge.svg)](https://github.com/O-Square/nestjs-production-starter/actions/workflows/ci.yml)

A NestJS API you could hand to a client on day one: real OAuth login, tenant isolation enforced twice, tests against a real Postgres, CI, logs and traces, and an optional MCP endpoint for AI assistants.

<!-- TODO(human): 20-second demo GIF: docker compose up, smoke test, Claude Code calling find_tasks -->

## Quick start

You need Docker, curl and bash.

```bash
git clone https://github.com/O-Square/nestjs-production-starter.git && cd nestjs-production-starter
docker compose up --build -d
scripts/smoke.sh
```

That starts Postgres, Keycloak, Jaeger and the API, runs the migrations, and checks the whole stack from the outside with real tokens: login, tenant isolation, MCP and tracing. Then try it yourself:

```bash
TOKEN=$(scripts/get-token.sh alice)
curl -H "Authorization: Bearer $TOKEN" localhost:3000/projects
```

Demo users (password = username): `alice` and `bob` belong to two different tenants; `carol` belongs to none and gets a 403. Keycloak's admin console is at http://localhost:8080 (admin / admin), traces at http://localhost:16686. Every credential in this setup is a local demo value.

## What's inside

| | | Read more |
| --- | --- | --- |
| **Auth** | The API is an OAuth resource server: it validates Keycloak's tokens locally and checks issuer, audience, expiry and algorithm, not just the signature. Every route is protected unless marked `@Public()`. | [ADR 0005](docs/adr/0005-validate-tokens-locally-as-a-resource-server.md) |
| **Tenant isolation, twice** | Every query filters on the tenant from the token. Underneath, Postgres row-level security enforces the same rule, so a forgotten `WHERE` still can't leak another tenant's rows. | [ADR 0006](docs/adr/0006-row-level-security-as-the-safety-net.md) |
| **Tests** | Unit tests, integration tests against a real Postgres with RLS on, and a smoke test of the running stack with real Keycloak tokens. | [docs/testing.md](docs/testing.md) |
| **CI** | Three parallel GitHub Actions jobs, SHA-pinned actions, Dependabot. | [ADR 0007](docs/adr/0007-ci-with-a-real-keycloak-smoke-test.md) |
| **Logs and traces** | One JSON log line per request with request id, tenant, user and trace id; secrets redacted in logs and spans. OpenTelemetry traces over OTLP. | [docs/observability.md](docs/observability.md) |
| **MCP** | `POST /mcp` with three task-shaped tools for AI assistants, behind the same login. The tenant comes from the token, never from the model. | [docs/mcp.md](docs/mcp.md) |

The sample domain (projects and tasks) is deliberately small, so the patterns stay visible.

## How it fits together

```mermaid
flowchart LR
    user["Client app or AI assistant"] -- "1. log in" --> kc["Keycloak"]
    user -- "2. Bearer token" --> api["NestJS API<br/>REST + /mcp"]
    api -- "signing keys, cached" --> kc
    api -- "as app_api, inside<br/>set_config('app.tenant_id')" --> pg[("Postgres 18<br/>row-level security")]
    api -- "OTLP traces" --> jaeger["Jaeger"]
    migrate["migrate (one-shot)"] -- "as owner" --> pg
```

## The API

| Method | Path | What it does |
| --- | --- | --- |
| GET | `/health` | Liveness (public) |
| GET | `/health/ready` | Readiness with a database check (public) |
| GET | `/projects` | Your tenant's projects |
| POST | `/projects` | Create a project: `{"name": "..."}` |
| GET | `/projects/:id` | One project |
| GET | `/projects/:id/tasks?status=todo` | A project's tasks, optionally by status |
| POST | `/projects/:id/tasks` | Add a task: `{"title": "...", "dueDate": "2027-01-31"}` |
| PATCH | `/tasks/:id` | Change status: `{"status": "todo" \| "in_progress" \| "done"}` |
| POST | `/mcp` | MCP over Streamable HTTP, when `MCP_ENABLED=true` (on in Compose) |

There is no tenant id in any URL or body; a body that tries to send one is rejected. Another tenant's records answer 404, never 403.

### Connect an AI assistant

```bash
claude mcp add --transport http projects http://localhost:3000/mcp \
  --header "Authorization: Bearer $(scripts/get-token.sh alice)"
```

Then ask Claude "what's open in my projects?". Tools, OAuth discovery and security notes: [docs/mcp.md](docs/mcp.md).

## Development

Needs Node 26 and pnpm 12.

```bash
cp .env.example .env
docker compose up -d postgres keycloak
pnpm install && pnpm db:migrate && pnpm dev
```

| Command | What it does |
| --- | --- |
| `pnpm test` | Unit tests, no Docker needed |
| `pnpm test:int` | Integration tests against a real Postgres (Docker, or `TEST_DATABASE_URL`) |
| `pnpm test:cov` | Both, with coverage |
| `pnpm lint && pnpm typecheck` | oxlint and the TypeScript compiler |
| `pnpm db:generate --name <what>` | A migration from changes to `src/db/schema.ts` |
| `scripts/smoke.sh` | End-to-end check of a running stack |

Upgrading a local setup from before row-level security? Run `docker compose down -v` once, so Postgres creates the API's database role.

## Before you ship it

The starter is safe by default, but the demo values are demo values. When you make it yours:

- [ ] Replace the demo realm: your own clients and users, no password grant, no `admin/admin`.
- [ ] Create the API's database role with a real password, as a member of `app_rw` (see `docker/postgres/init/01-roles.sql`), and keep the owner's credentials for migrations only.
- [ ] Set `OIDC_ISSUER`, `OIDC_AUDIENCE` and `PUBLIC_URL` to your real URLs, all over HTTPS.
- [ ] Decide on CORS (off by default) and rate limiting (not included) for your clients.
- [ ] Set a trace sampler (`OTEL_TRACES_SAMPLER=parentbased_traceidratio`) and a log retention period.
- [ ] Turn on required status checks for `main` once the repo is public or on a paid plan.

## Decisions

Every real choice has a short record in [docs/adr/](docs/adr/): ESM and Vitest, Dependabot, typed config, Drizzle, token validation, row-level security, CI, observability and MCP. What I learned building it, step by step: [LEARNINGS.md](LEARNINGS.md).

## Credits

Built on [NestJS](https://nestjs.com), [Drizzle ORM](https://orm.drizzle.team), [jose](https://github.com/panva/jose), [Keycloak](https://www.keycloak.org), [Testcontainers](https://testcontainers.com), [pino](https://getpino.io), [OpenTelemetry](https://opentelemetry.io), [Jaeger](https://www.jaegertracing.io) and the [MCP TypeScript SDK](https://github.com/modelcontextprotocol/typescript-sdk).

## Learn more

How it was built, and why, in a blog series: [The NestJS starter I wish I had](https://www.osquare.studio/blog/nestjs-production-starter). Each part covers one theme and links to the pull requests behind it.

1. [Start from what the framework generates today](https://www.osquare.studio/blog/nestjs-production-starter/start-from-todays-defaults): ESM, Vitest, oxlint, pinned TypeScript and config validated at boot
2. [A valid signature is not enough](https://www.osquare.studio/blog/nestjs-production-starter/a-valid-signature-is-not-enough): checking tokens from Keycloak properly
3. [Tenant A must never see tenant B](https://www.osquare.studio/blog/nestjs-production-starter/tenant-a-must-never-see-tenant-b): row-level security with Postgres
4. [Tests that use the real thing](https://www.osquare.studio/blog/nestjs-production-starter/tests-that-use-the-real-thing): Testcontainers, a fake identity provider and the smoke test
5. [Logs and traces that don't leak](https://www.osquare.studio/blog/nestjs-production-starter/logs-and-traces-that-dont-leak): pino and OpenTelemetry on ESM
6. [Your API as an MCP server](https://www.osquare.studio/blog/nestjs-production-starter/your-api-as-an-mcp-server): AI assistants without giving the model the keys

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) and the [Code of Conduct](CODE_OF_CONDUCT.md).

## License

[MIT](LICENSE)
