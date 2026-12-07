# 0005. Validate access tokens locally as a resource server

Date: 2026-12-07
Status: accepted

## Context

The API must know, on every request, who is calling and for which tenant. Keycloak issues the tokens (OAuth 2.1 and OpenID Connect). A resource server can check a token in two ways: validate the JWT itself with the identity provider's public keys, or ask the identity provider about every token (introspection, RFC 7662).

## Decision

- **Local JWT validation** with jose: keys come from the `jwks_uri` in the OIDC discovery document, are cached, and are refetched at most every 30 seconds when an unknown key id appears.
- **Every claim that matters is checked**: signature, `iss` equal to `OIDC_ISSUER`, `aud` containing `OIDC_AUDIENCE`, `exp` with 5 seconds of clock tolerance, `sub` present, and an algorithm from an asymmetric-only allowlist. The discovery document's issuer must match too.
- **The tenant is a token claim** (`tenant_id` by default), mapped from a Keycloak user attribute that only admins can view or edit. The tenant is never read from the URL, query or body.
- **Short-lived access tokens** (5 minutes in the demo realm) stand in for revocation.
- **Fail closed**: a global guard protects every route; `@Public()` is the only exception.

## Consequences

- No network call to Keycloak per request, and the API keeps working through short Keycloak outages while keys are cached.
- A revoked session stays usable until its access token expires (up to 5 minutes). If a client needs instant revocation, add introspection for the sensitive routes only.
- New signing keys must be published before they are used: within the 30-second refetch cooldown, a token signed with a brand-new key is rejected. Keycloak's passive keys handle this; other identity providers may need a waiting period after rotation.
- In Docker the API reaches Keycloak at a different address than the issuer in the token. `OIDC_DISCOVERY_URL` covers that; the issuer check stays strict.
- Moving the tenant to Keycloak Organizations later changes the claim's shape (a list), not the design: `OIDC_TENANT_CLAIM` and one function in `TokenVerifier`.
