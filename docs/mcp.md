# The MCP endpoint

An optional [Model Context Protocol](https://modelcontextprotocol.io) server at `POST /mcp`, so AI assistants such as Claude can work with a tenant's projects and tasks. It's on in the Compose stack and off by default elsewhere (`MCP_ENABLED=true` to switch it on).

## Three tools, shaped around questions

| Tool | Answers | Calls |
| --- | --- | --- |
| `find_tasks` | "What's open?", "What's left in Launch?", "What did we finish?" Also how a model finds project and task ids. | `ProjectsService.list/get`, `TasksService.list` |
| `create_task` | "Add 'write the announcement' to Launch, due Friday." | `ProjectsService.get`, `TasksService.create` |
| `update_task_status` | "I finished the copy." | `TasksService.updateStatus` |

They are deliberately few, and named after what a user asks rather than after REST endpoints. Each one parses its input, calls an existing service and returns a few lines of text with the ids a follow-up call needs. There's no business logic in `src/mcp/`: what counts as an "open" task lives in the domain (`OPEN_TASK_STATUSES`), and permissions and tenant isolation are the same code paths the HTTP API uses.

**No tool takes a tenant.** The tenant comes from the verified access token, which the controller hands to the SDK as `authInfo`; tools read it from there. A model can't name another tenant even if a prompt tells it to.

Errors a model can act on ("Project not found") come back as tool errors with that message. Anything unexpected comes back as a generic error, so database messages never reach the model.

## Connecting a client

With the stack running (`docker compose up --build`):

**Claude Code**, with a token from the demo realm:

```bash
claude mcp add --transport http projects http://localhost:3000/mcp \
  --header "Authorization: Bearer $(scripts/get-token.sh alice)"
```

Then ask "what's open in my projects?". Tokens from the demo realm last five minutes; run the command again for a fresh one.

**MCP Inspector**: `npx @modelcontextprotocol/inspector`, transport "Streamable HTTP", URL `http://localhost:3000/mcp`, and an `Authorization: Bearer …` header. The Inspector's web UI sends an `Origin` header, so allow it first: `MCP_ALLOWED_ORIGINS=http://localhost:6274`.

**By hand**:

```bash
curl -s localhost:3000/mcp -H "Authorization: Bearer $(scripts/get-token.sh alice)" \
  -H 'Content-Type: application/json' -H 'Accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"find_tasks","arguments":{}}}'
```

## How a client finds the login server

MCP clients are OAuth clients, and the MCP authorization spec builds on OAuth 2.1 metadata discovery:

1. The client calls `/mcp` without a token and gets `401` with `WWW-Authenticate: Bearer …, resource_metadata="<PUBLIC_URL>/.well-known/oauth-protected-resource/mcp"`.
2. That document (RFC 9728) names Keycloak's realm as the authorization server.
3. The client reads Keycloak's metadata, logs the user in (authorization code with PKCE) and calls `/mcp` with the token.
4. The API validates the token exactly as for the REST endpoints: issuer, audience `projects-api`, expiry, tenant claim.

Steps 1, 2 and 4 are implemented and tested. Step 3 is between the client and Keycloak, and needs two things from your realm that the demo realm doesn't set up:

- **A client the MCP client can use.** Either register one per client (a public client with your redirect URIs and PKCE), or allow dynamic client registration in Keycloak (Realm settings → Client registration). Keycloak's anonymous registration policies are strict by default: trusted hosts and allowed client scopes need configuring.
- **The right audience.** The spec asks clients to send a `resource` parameter (RFC 8707) so tokens are bound to the MCP server. If your Keycloak doesn't put that into `aud`, keep the audience mapper (as the demo realm does) so tokens carry `projects-api`, the audience the API checks.

Until then, a token passed in a header (as above) is the dependable way to connect.

## Security notes

- **Origin check**: the spec requires servers to validate `Origin` against DNS rebinding. Requests with an `Origin` not listed in `MCP_ALLOWED_ORIGINS` get `403`. Desktop and CLI clients send none.
- **Stateless**: every `POST` gets a fresh server and transport. There are no sessions to hijack or store, and any replica can answer. `GET` and `DELETE` answer `405`.
- **Same guard as REST**: one `AuthGuard`, one `TokenVerifier`, one set of tests for what a valid token is.
- **Annotations** tell clients `find_tasks` is read-only and `update_task_status` is idempotent, so a client can choose to run those without asking. They are hints for clients, not security: the server enforces nothing based on them.
