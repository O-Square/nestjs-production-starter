# Changelog

All notable changes to this project. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/).

## [0.1.0] - unreleased

The first release: every step of the build plan.

### Added

- NestJS 12 skeleton (ESM, TypeScript 6, Vitest, oxlint) with configuration validated at boot, liveness and readiness endpoints, a multi-stage Dockerfile and Docker Compose.
- Projects and tasks domain with Drizzle migrations, per-tenant unique names and a composite foreign key that keeps tasks inside their tenant.
- OAuth resource server: tokens from Keycloak validated locally (issuer, audience, expiry, algorithm allowlist), a global guard with `@Public()` as the only exception, and a demo realm with two tenants.
- Tenant isolation twice: explicit tenant filters plus Postgres row-level security, with the API on its own database role and a boot check that refuses roles that bypass RLS.
- Integration tests against a real Postgres (Testcontainers or `TEST_DATABASE_URL`) with RLS on, and a full two-tenant journey test.
- CI on GitHub Actions: checks, integration tests and a Docker smoke test with the real Keycloak. Dependabot for npm, actions, Docker and Compose.
- Structured JSON logs with request ids, tenant and user, and redaction of secrets; OpenTelemetry traces with Jaeger in Compose.
- Optional MCP endpoint with three task-shaped tools, protected resource metadata for OAuth discovery, and origin validation.

[0.1.0]: https://github.com/O-Square/nestjs-production-starter/releases/tag/v0.1.0
