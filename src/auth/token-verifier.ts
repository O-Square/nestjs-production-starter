import { Injectable } from '@nestjs/common';
import {
  createRemoteJWKSet,
  errors,
  type JWTPayload,
  type JWTVerifyGetKey,
  jwtVerify,
} from 'jose';
import { InjectEnv } from '../config/config.module.js';
import type { Env } from '../config/env.js';
import { isTenantId } from '../tenancy/tenant-id.js';
import { OidcDiscovery } from './oidc-discovery.js';
import type { Principal } from './principal.js';

/** The token is not acceptable: answer 401. */
export class InvalidTokenError extends Error {
  override name = 'InvalidTokenError';
}

/** The token is fine but carries no usable tenant: answer 403. */
export class MissingTenantError extends Error {
  override name = 'MissingTenantError';
  constructor() {
    super('The access token is not bound to a tenant');
  }
}

/** We could not check the token (identity provider down or misconfigured): answer 503. */
export class AuthUnavailableError extends Error {
  override name = 'AuthUnavailableError';
}

/**
 * Validates access tokens as an OAuth resource server, locally, with the
 * identity provider's published keys. No call to the identity provider per
 * request: keys are fetched once, cached, and refetched when a token arrives
 * with a key id we haven't seen (a key rotation).
 */
@Injectable()
export class TokenVerifier {
  private keys: JWTVerifyGetKey | undefined;

  constructor(
    @InjectEnv() private readonly env: Env,
    private readonly discovery: OidcDiscovery,
  ) {}

  async verify(token: string): Promise<Principal> {
    const payload = await this.verifySignatureAndClaims(token);

    const tenantId = payload[this.env.OIDC_TENANT_CLAIM];
    if (!isTenantId(tenantId)) throw new MissingTenantError();

    return {
      subject: payload.sub!,
      tenantId,
      clientId: typeof payload.azp === 'string' ? payload.azp : undefined,
      scopes:
        typeof payload.scope === 'string'
          ? payload.scope.split(' ').filter(Boolean)
          : [],
      expiresAt: payload.exp!,
      token,
    };
  }

  private async verifySignatureAndClaims(token: string): Promise<JWTPayload> {
    const keys = await this.keySet();
    try {
      const { payload } = await jwtVerify(token, keys, {
        // A valid signature only proves the identity provider signed it.
        // These checks prove it was signed by *our* identity provider
        // (issuer), for *this* API (audience), recently (exp, with a little
        // clock skew), with an algorithm we chose rather than one the token
        // header chose.
        issuer: this.env.OIDC_ISSUER,
        audience: this.env.OIDC_AUDIENCE,
        algorithms: this.env.OIDC_ALGORITHMS,
        requiredClaims: ['sub', 'exp'],
        clockTolerance: 5,
      });
      return payload;
    } catch (error) {
      if (error instanceof errors.JWKSTimeout) {
        throw new AuthUnavailableError('Fetching signing keys timed out');
      }
      if (error instanceof errors.JOSEError) {
        throw new InvalidTokenError(error.code);
      }
      // Anything else (a network error while refetching keys) is ours, not
      // the caller's fault.
      throw new AuthUnavailableError(
        error instanceof Error ? error.message : String(error),
      );
    }
  }

  private async keySet(): Promise<JWTVerifyGetKey> {
    if (this.keys) return this.keys;
    try {
      const { jwks_uri } = await this.discovery.metadata();
      this.keys = createRemoteJWKSet(new URL(jwks_uri), {
        timeoutDuration: 5_000,
        // At most one refetch per 30 s, so a flood of tokens with made-up key
        // ids can't turn us into a denial-of-service tool against Keycloak.
        cooldownDuration: 30_000,
        cacheMaxAge: 10 * 60_000,
      });
      return this.keys;
    } catch (error) {
      throw new AuthUnavailableError(
        error instanceof Error ? error.message : String(error),
      );
    }
  }
}
