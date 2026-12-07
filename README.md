# nestjs-production-starter

[![CI](https://github.com/O-Square/nestjs-production-starter/actions/workflows/ci.yml/badge.svg)](https://github.com/O-Square/nestjs-production-starter/actions/workflows/ci.yml)

A production-ready NestJS API you could hand to a client on day one: real auth, tenant isolation, tests, CI and an optional MCP module.

> **Work in progress.** The skeleton runs; the features below land one step at a time. The build plan is in [docs/PLAN.md](docs/PLAN.md).

<!-- TODO(human): 20-second demo GIF -->

## What's planned

- One sample domain (projects and tasks) that shows every pattern without hiding it in business logic
- Auth through OAuth 2.1 and OpenID Connect, with Keycloak; the API validates tokens as a resource server
- Tenant isolation twice: a tenant filter in every query, plus Postgres row-level security as the safety net
- Tests against a real Postgres with Testcontainers, and CI on GitHub Actions
- Structured logs and OpenTelemetry traces
- An optional MCP module with three task-shaped tools over Streamable HTTP, behind the same Keycloak login

## Quick start

The three-command version arrives at launch. Today you can run the whole stack (Postgres, Keycloak, migrations, the API):

```bash
docker compose up --build
TOKEN=$(scripts/get-token.sh alice)
curl -H "Authorization: Bearer $TOKEN" localhost:3000/projects
```

Demo users (password = username): `alice` and `bob` belong to two different tenants; `carol` belongs to none and gets a 403. Keycloak's admin console is at http://localhost:8080 (admin / admin). Every credential in this setup is a local demo value.

### The API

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

The tenant always comes from the access token. There is no tenant id in any URL or body; a body that tries to send one is rejected.

### Tenant isolation, twice

Every query filters on the caller's tenant. Under that, Postgres row-level security enforces the same rule: the API connects as a role the policies apply to, and each query runs in a transaction that tells Postgres which tenant it serves. A query that forgets its filter still sees only one tenant's rows. Details in [ADR 0006](docs/adr/0006-row-level-security-as-the-safety-net.md) and [the migration](drizzle/0001_row-level-security.sql).

> Upgrading an existing local setup? The API's database role is created when the Postgres volume is first initialised, so run `docker compose down -v` once.

### Development with hot reload

Needs Node 26 and pnpm 12:

```bash
cp .env.example .env
docker compose up -d postgres keycloak
pnpm install && pnpm db:migrate && pnpm dev
```

## Your API as an MCP server

With `MCP_ENABLED=true` (on in Compose), `POST /mcp` lets AI assistants work with a tenant's projects and tasks through three tools: `find_tasks`, `create_task` and `update_task_status`. Same login, same tenant isolation: the tenant comes from the token, never from the model. Connect Claude Code:

```bash
claude mcp add --transport http projects http://localhost:3000/mcp \
  --header "Authorization: Bearer $(scripts/get-token.sh alice)"
```

Details, OAuth discovery and security notes: [docs/mcp.md](docs/mcp.md).

## Logs and traces

Every request is one JSON log line with a request id, the tenant, the user and the trace id; tokens and secrets are redacted. With `docker compose up`, traces go to Jaeger at http://localhost:16686. Details: [docs/observability.md](docs/observability.md).

## Tests

`pnpm test` runs the unit tests; `pnpm test:int` runs the integration tests against a real Postgres with row-level security on (Docker, or set `TEST_DATABASE_URL`). With the stack running, `scripts/smoke.sh` checks it end to end with real Keycloak tokens. CI runs all three on every pull request. How the layers fit together: [docs/testing.md](docs/testing.md).

## Decisions

Every real choice has a short record in [docs/adr/](docs/adr/).

## Learn more

Links to the blog post, video and newsletter will be added at launch.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) and the [Code of Conduct](CODE_OF_CONDUCT.md).

## License

[MIT](LICENSE)
