# nestjs-production-starter

A production-ready NestJS API you could hand to a client on day one: real auth, tenant isolation, tests, CI and an optional MCP module.

> **Work in progress.** There is nothing to run yet. The build plan is in [docs/PLAN.md](docs/PLAN.md).

<!-- TODO(human): 20-second demo GIF -->

## What's planned

- One sample domain (projects and tasks) that shows every pattern without hiding it in business logic
- Auth through OAuth 2.1 and OpenID Connect, with Keycloak; the API validates tokens as a resource server
- Tenant isolation twice: a tenant filter in every query, plus Postgres row-level security as the safety net
- Tests against a real Postgres with Testcontainers, and CI on GitHub Actions
- Structured logs and OpenTelemetry traces
- An optional MCP module with three task-shaped tools over Streamable HTTP, behind the same Keycloak login

## Quick start

Coming soon: three commands from clone to a running API.

## Learn more

Links to the blog post, video and newsletter will be added at launch.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) and the [Code of Conduct](CODE_OF_CONDUCT.md).

## License

[MIT](LICENSE)
