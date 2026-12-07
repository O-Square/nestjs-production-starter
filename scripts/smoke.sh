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

echo "Smoke test passed."
