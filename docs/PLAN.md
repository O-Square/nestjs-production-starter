# Plan: nestjs-production-starter

**Current step:** Launch. All eight steps are built; what's left is in the checklists below.

Playbook repo 1 · Phase 0 · Main thing you learn: auth, multi-tenancy, testing, CI, the MCP basics

Copied from the OSquare Repo Playbook (Oct 15, 2026). When you start a new step, update **Current step** above. Claude works only on that step.

A production-ready NestJS API you could hand to a client on day one: real auth, tenant isolation, tests, CI and an optional MCP module. It is the OSquare flagship and sales demo.

## Scope for v1

- One sample domain (projects and tasks) that shows every pattern without hiding it in business logic.
- Auth through OAuth 2.1 and OpenID Connect, with Keycloak in Docker Compose; the API validates tokens as a resource server.
- Tenant isolation twice: a tenant filter in every query, plus Postgres row-level security as the safety net.
- Tests against a real Postgres with Testcontainers; CI on GitHub Actions.
- Structured logs and OpenTelemetry traces.
- An optional MCP module with three task-shaped tools over Streamable HTTP, behind the same Keycloak login.

## Stack

NestJS, TypeScript, Postgres, Drizzle or Prisma (pick one), Keycloak, Docker Compose, Vitest or Jest, Testcontainers, GitHub Actions, the MCP TypeScript SDK.

## Steps

| Step | What you build | What you learn | You write it yourself |
| --- | --- | --- | --- |
| 1 | Skeleton: modules, config validated at boot, health endpoint, Docker Compose | Twelve-factor config, NestJS structure | The config schema |
| 2 | Sample domain and migrations | Migrations, repository pattern | The repository layer |
| 3 | Keycloak and the token guard | OIDC discovery, JWKS, why a valid signature is not enough (issuer, audience, expiry) | The audience and issuer checks |
| 4 | Tenant isolation with row-level security | RLS policies, setting the tenant per request | The RLS policy and the "tenant A can't read B" test |
| 5 | Integration tests | Testing against real dependencies | One full integration test |
| 6 | CI pipeline | Caching, required checks, Docker builds | The workflow file |
| 7 | Logs and traces | OpenTelemetry basics, correlation IDs | The log redaction rule |
| 8 | MCP module | MCP server basics, tool design, pointing clients to Keycloak | The three tool descriptions |

Note for step 6: on GitHub's free org plan, required checks only work on public repos. Make this repo public before step 6, or set up required checks at launch.

## Best practices

- Validate configuration at startup and crash early when a variable is missing.
- Take the tenant only from the token, never from a request parameter.
- Keep MCP tools thin: they call existing services and contain no business logic.
- Record each real decision in a short ADR under `docs/adr/`.
- Turn on Dependabot or Renovate from the first commit.

## Done when

- [x] One command starts everything: `docker compose up --build -d`.
- [x] The README quick start takes three commands: clone, `docker compose up`, `scripts/smoke.sh`.
- [x] The tenant isolation test passes in CI (integration job, and the smoke test against the real stack).
- [ ] A demo GIF is in the README.

## Content

- Blog: "The NestJS starter I wish I had: auth, tenants and tests from day one"
- Video: "Tenant A must never see tenant B: row-level security in 10 minutes"
- Clips: "Valid token, wrong audience", "The one line that leaks every tenant's data", "Your API as an MCP server in 60 seconds"

## Claude Code handover

Paste this at the start of each step's session.

```text
Read CLAUDE.md and docs/PLAN.md. We are building nestjs-production-starter.
Today's step: <number and name>.
First explore and tell me what exists. Then propose a plan in plan mode:
files you will touch and the tests you will write first.
Rules for this repo: the tenant comes only from the token, every query goes
through the tenant-scoped repository, and RLS stays enabled in tests.
Leave <the part from the table> to me as TODO(human).
Ask before adding dependencies. Stop when the step's tests pass.
```

## The rhythm for every step

1. **Explore:** "Read the repo and docs/PLAN.md. Don't write code yet. Tell me what exists."
2. **Plan:** switch to plan mode and ask for a plan for the current step. Compare it with the plan you wrote yourself.
3. **Build:** tests first. Claude writes the boilerplate; you write the `TODO(human)` pieces.
4. **Verify:** run tests, lint and type checks. Ask Claude to walk you through the diff and the riskiest lines.
5. **Learn:** ask for three quiz questions, then add a few lines to LEARNINGS.md.
6. **Commit:** one small commit per step, in your words, then push.

Before each step, write two or three sentences on how you would do it, then compare with Claude's plan. The gap is what you learn.

## Release checklist

**The repo**

- [ ] README with a one-line promise, a 20-second GIF, a three-command quick start, and links to the blog post, video and newsletter
- [x] LICENSE (MIT), CONTRIBUTING.md, CODE_OF_CONDUCT.md, issue and pull request templates
- [ ] Contact method filled in CODE_OF_CONDUCT.md
- [x] CI green, with the badge in the README
- [ ] A tagged release with a short changelog (CHANGELOG.md is ready; tag `v0.1.0` after merging)
- [ ] No secrets anywhere in the history: run a secret scanner such as gitleaks before making it public
- [x] Credits for everything you built on
- [ ] Repo made public: `gh repo edit O-Square/nestjs-production-starter --visibility public --accept-visibility-change-consequences`

**Content, on launch day**

- [ ] Blog post, drafted from LEARNINGS.md
- [ ] Long video plus 4 to 6 clips
- [ ] Newsletter issue and LinkedIn post
- [ ] Added to the OSquare org README table and pinned
- [ ] Shared in the directories and communities that fit

**One week later**

- [ ] Answer every issue and comment
- [ ] Add stars, visitors and inbound messages to your Friday numbers
- [ ] Turn the most common question into a README FAQ entry
