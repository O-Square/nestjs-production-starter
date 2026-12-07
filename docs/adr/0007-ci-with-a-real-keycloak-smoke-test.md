# 0007. CI in three jobs, ending with a real Keycloak smoke test

Date: 2026-12-07
Status: accepted

## Context

The unit and integration tests replace the identity provider with an in-process issuer, which keeps them fast and deterministic. Nothing in them runs the Docker image, `main.ts`, the migration command, the Postgres init script or the Keycloak realm. Those are exactly the pieces that break when someone else clones the repo.

## Decision

GitHub Actions with three parallel jobs on every push to `main` and every pull request (of any base, so stacked pull requests are checked):

1. **checks**: lint, types, formatting, unit tests, build. Fails fast, in about 30 seconds.
2. **integration**: the integration suite against a Testcontainers Postgres, with row-level security on.
3. **smoke**: builds the image with BuildKit's GitHub Actions cache, starts the whole Compose stack with the real Keycloak, and runs `scripts/smoke.sh` with real tokens.

Hardening: a read-only `GITHUB_TOKEN`, actions pinned to commit SHAs (Dependabot updates them), and cancel-in-progress for superseded pull request runs.

## Consequences

- A broken realm import, a missing file in the image or a wrong role in the init script fails CI, not the first person who runs the quick start.
- The smoke job is the slowest (about two minutes, mostly Keycloak starting). Acceptable while it runs in parallel with the others.
- SHA pins are unreadable on their own; the trailing `# vX.Y.Z` comment says what they are.
- Required status checks need branch protection, which GitHub's free plan only offers on public repositories. Turn them on when the repo goes public (the commands are in the step 6 pull request).
