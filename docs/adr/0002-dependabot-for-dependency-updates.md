# 0002. Dependabot for dependency updates

Date: 2026-12-07
Status: accepted

## Context

The playbook says to turn on Dependabot or Renovate from the first commit. Both work. Renovate is more configurable; Dependabot is built into GitHub.

## Decision

Dependabot, configured in `.github/dependabot.yml`, for npm, GitHub Actions, the Dockerfile and the Compose file. Minor and patch updates are grouped (NestJS and OpenTelemetry get their own groups because their packages move together); majors arrive one by one.

## Consequences

- Nothing to install or host: anyone who forks the starter gets updates without signing up for an app.
- Grouping keeps the weekly noise to a couple of pull requests.
- If we need Renovate-only features (auto-merge rules per package, a dependency dashboard), switching is a one-file change.
