# Architecture decision records

One short file per real decision, numbered in order: `0001-choose-the-orm.md`, `0002-...`. Write it when you make the decision, not afterwards.

## Template

```markdown
# 0001. <The decision in a few words>

Date: YYYY-MM-DD
Status: proposed | accepted | superseded by 000N

## Context
What forces the decision, in a few sentences.

## Decision
What you chose, and the options you didn't.

## Consequences
What gets easier, what gets harder, what to watch.
```

## Decisions

- [0001. Follow the Nest 12 defaults: ESM, Vitest, oxlint, TypeScript 6](0001-follow-the-nest-12-defaults.md)
- [0002. Dependabot for dependency updates](0002-dependabot-for-dependency-updates.md)
- [0003. A typed config object instead of @nestjs/config](0003-typed-config-without-nestjs-config.md)
- [0004. Drizzle over Prisma](0004-drizzle-over-prisma.md)
- [0005. Validate access tokens locally as a resource server](0005-validate-tokens-locally-as-a-resource-server.md)
- [0006. Row-level security as the safety net under tenant filters](0006-row-level-security-as-the-safety-net.md)
- [0007. CI in three jobs, ending with a real Keycloak smoke test](0007-ci-with-a-real-keycloak-smoke-test.md)
- [0008. pino for logs, OpenTelemetry for traces, one redaction rule for both](0008-pino-logs-and-opentelemetry-traces.md)
- [0009. A thin, stateless MCP endpoint inside the API](0009-a-thin-stateless-mcp-endpoint.md)
