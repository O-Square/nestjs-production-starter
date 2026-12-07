#!/usr/bin/env bash
# End-to-end check of a running stack (docker compose up): the built image,
# the real Keycloak, the migrations and row-level security, from the outside.
#
#   docker compose up -d --build && scripts/smoke.sh
set -euo pipefail

api="${API_URL:-http://localhost:3000}"
body="$(mktemp)"
trap 'rm -f "$body"' EXIT

fail() {
  echo "FAIL: $*" >&2
  echo "--- response body:" >&2
  cat "$body" >&2 || true
  exit 1
}

# expect <status> <description> <curl args...>
expect() {
  local want="$1" what="$2"
  shift 2
  local got
  got="$(curl --silent --output "$body" --write-out '%{http_code}' "$@")"
  [[ "$got" == "$want" ]] || fail "$what: expected $want, got $got"
  echo "ok   $want  $what"
}

echo "Waiting for $api/health/ready ..."
for _ in $(seq 1 90); do
  curl --silent --fail "$api/health/ready" >/dev/null && break
  sleep 2
done
expect 200 "readiness" "$api/health/ready"

alice="$(scripts/get-token.sh alice)"
bob="$(scripts/get-token.sh bob)"
carol="$(scripts/get-token.sh carol)"

expect 401 "no token is turned away" "$api/projects"
expect 403 "a user without a tenant is refused" \
  -H "Authorization: Bearer $carol" "$api/projects"

expect 201 "alice creates a project" -X POST \
  -H "Authorization: Bearer $alice" -H 'Content-Type: application/json' \
  -d "{\"name\":\"Smoke $(date +%s%N)\"}" "$api/projects"
project_id="$(node -e 'console.log(JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")).id)' "$body")"

expect 201 "alice adds a task" -X POST \
  -H "Authorization: Bearer $alice" -H 'Content-Type: application/json' \
  -d '{"title":"Check the smoke test"}' "$api/projects/$project_id/tasks"
expect 200 "alice reads her project" \
  -H "Authorization: Bearer $alice" "$api/projects/$project_id"
expect 404 "bob cannot see alice's project" \
  -H "Authorization: Bearer $bob" "$api/projects/$project_id"
expect 404 "bob cannot list alice's tasks" \
  -H "Authorization: Bearer $bob" "$api/projects/$project_id/tasks"

# MCP, when it's switched on: an unauthenticated call is pointed at the
# protected resource metadata, and an authenticated one lists the tools.
if [[ "$(curl --silent --output /dev/null --write-out '%{http_code}' "$api/.well-known/oauth-protected-resource/mcp")" == "200" ]]; then
  expect 401 "mcp without a token" -X POST "$api/mcp"
  challenge="$(curl --silent --output /dev/null --dump-header - -X POST "$api/mcp" | tr -d '\r' | grep -i '^www-authenticate:' || true)"
  [[ "$challenge" == *resource_metadata=* ]] || fail "mcp 401 has no resource_metadata: $challenge"
  echo "ok        mcp 401 points to its resource metadata"
  expect 200 "mcp lists its tools" -X POST "$api/mcp" \
    -H "Authorization: Bearer $alice" -H 'Content-Type: application/json' \
    -H 'Accept: application/json, text/event-stream' \
    -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
  grep -q '"find_tasks"' "$body" || fail "tools/list has no find_tasks"
else
  echo "skip      MCP is switched off"
fi

# Tracing, when Jaeger runs next to the API: the API must show up as a
# service, which happens once its first spans arrive. That proves the ESM
# instrumentation hook and the OTLP export work in the image. (Jaeger v2's
# query API is /api/v3; the old /api/services and /api/traces are gone.)
# (The answer is captured before matching: with pipefail, `curl | grep -q`
# can fail on a match, because grep exits early and curl gets SIGPIPE.)
jaeger="${JAEGER_URL:-http://localhost:16686}"
if curl --silent --fail --output /dev/null "$jaeger/"; then
  found=""
  for _ in $(seq 1 30); do
    services="$(curl --silent "$jaeger/api/v3/services" || true)"
    if [[ "$services" == *'"nestjs-production-starter"'* ]]; then
      found=yes
      break
    fi
    sleep 1
  done
  if [[ -z "$found" ]]; then
    echo "Last answer from $jaeger/api/v3/services: ${services:0:400}" >&2
    fail "no trace for nestjs-production-starter in Jaeger"
  fi
  echo "ok        traces reach Jaeger"
else
  echo "skip      Jaeger is not running, tracing not checked"
fi

echo "Smoke test passed."
