#!/usr/bin/env bash
# Prints an access token for a demo user of the local Keycloak.
#
#   scripts/get-token.sh alice      # tenant 11111111-...
#   scripts/get-token.sh bob        # tenant 22222222-...
#   scripts/get-token.sh carol      # no tenant: the API answers 403
#
# Local development only. It uses the password grant, which OAuth 2.1 drops;
# real clients use the authorization code flow with PKCE. Demo passwords equal
# the usernames.
set -euo pipefail

user="${1:-alice}"
password="${2:-$user}"
issuer="${OIDC_ISSUER:-http://localhost:8080/realms/osquare}"

curl --fail-with-body --silent --show-error \
  "$issuer/protocol/openid-connect/token" \
  --data grant_type=password \
  --data client_id=starter-cli \
  --data scope=openid \
  --data-urlencode "username=$user" \
  --data-urlencode "password=$password" |
  # A JWT never contains a double quote, so sed is enough: no jq or Node needed.
  sed -E 's/.*"access_token":"([^"]+)".*/\1/'
