# nestjs-production-starter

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

The three-command version arrives once auth is in. Today you can run the skeleton:

```bash
docker compose up --build          # Postgres, migrations, then the API
curl localhost:3000/health/ready   # {"status":"ok","checks":{"database":"up"}}
```

For development with hot reload (Node 26 and pnpm 12):

```bash
cp .env.example .env
docker compose up -d postgres
pnpm install && pnpm db:migrate && pnpm dev
```

## Decisions

Every real choice has a short record in [docs/adr/](docs/adr/).

## Learn more

Links to the blog post, video and newsletter will be added at launch.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) and the [Code of Conduct](CODE_OF_CONDUCT.md).

## License

[MIT](LICENSE)
