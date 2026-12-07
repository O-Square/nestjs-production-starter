# 0009. A thin, stateless MCP endpoint inside the API

Date: 2026-12-07
Status: accepted

## Context

Clients increasingly want their product usable from AI assistants. The Model Context Protocol is the common way to offer that: a server exposes tools, and assistants call them on a user's behalf. We need it without a second codebase, without a second auth system, and without giving a model any say over which tenant it works in.

## Decision

- **Inside the API**, as an optional Nest module (`MCP_ENABLED`), at `POST /mcp` over Streamable HTTP with the official TypeScript SDK.
- **Stateless**: a fresh `McpServer` and transport per request, JSON responses, no sessions.
- **Three task-shaped tools** (`find_tasks`, `create_task`, `update_task_status`), not one tool per endpoint. They only call existing services.
- **The same auth**: the global `AuthGuard` verifies the bearer token; the controller passes the principal to the SDK as `authInfo`; tools read the tenant from there and never take it as an argument.
- **Discoverable**: 401s on `/mcp` point to RFC 9728 protected resource metadata naming Keycloak as the authorization server.
- **Origin validation** for DNS rebinding protection, with an allowlist.

Rejected: a separate MCP service calling the REST API (a second deployment and a second token hop), and stateful sessions (would need sticky routing or a session store for no benefit to these tools).

## Consequences

- A rule fixed in a service is fixed for HTTP and MCP at once, and the tenant isolation tests cover both paths.
- Tool descriptions are part of the interface: a vague description makes models call the wrong tool. Review them like API docs.
- Full OAuth discovery from a client (login without pasting a token) depends on Keycloak configuration the demo realm doesn't include: client registration and audience binding. Documented in docs/mcp.md.
- Streaming tools (progress updates, long jobs) would need the SSE response mode; nothing here needs it yet.
