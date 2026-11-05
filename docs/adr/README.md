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

## Decisions waiting for an ADR

- Drizzle or Prisma
- Vitest or Jest
- Dependabot or Renovate (the playbook says from the first commit, so decide in step 1)
