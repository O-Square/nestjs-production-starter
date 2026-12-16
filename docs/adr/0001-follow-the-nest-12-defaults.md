# 0001. Follow the Nest 12 defaults: ESM, Vitest, oxlint, TypeScript 6

Date: 2026-12-07
Status: accepted

## Context

The plan left "Vitest or Jest" open. When this repo started, `nest new` on Nest 12 generated an ESM project with Vitest and oxlint, not the CommonJS + Jest + ESLint setup most tutorials still show. Two libraries we need (jose for tokens, the MCP SDK) are ESM-first, and npm's `latest` TypeScript is 7.0, the native compiler, which Nest CLI 12 and typescript-eslint don't support yet.

## Decision

- **ESM** (`"type": "module"`, `nodenext` resolution, `.js` extensions in imports), as Nest 12 generates.
- **Vitest**, not Jest. Vite 8 transforms TypeScript with oxc, which emits decorator metadata, so Nest's dependency injection works in tests without the SWC plugin older guides tell you to add.
- **oxlint** with type-aware rules, not ESLint + typescript-eslint. It is what Nest 12 generates and it is fast enough to run on every save.
- **TypeScript ~6.0**, pinned. Dependabot ignores TypeScript majors until Nest CLI moves.

## Consequences

- Fewer moving parts than the Jest + ts-jest + ESLint stack, and the test suite starts in well under a second.
- Every relative import needs a `.js` extension. The compiler tells you when you forget.
- oxlint has fewer rules than ESLint's ecosystem. If we miss one, add it rather than switching back.
- Revisit the TypeScript pin when `@nestjs/cli` depends on TypeScript 7.
