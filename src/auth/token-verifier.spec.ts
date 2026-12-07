import { randomUUID } from 'node:crypto';
import { exportSPKI, importJWK, SignJWT, UnsecuredJWT } from 'jose';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import {
  createSigningKey,
  TEST_AUDIENCE,
  TestIssuer,
} from '../../test/support/oidc-issuer.js';
import { parseEnv } from '../config/env.js';
import { OidcDiscovery } from './oidc-discovery.js';
import {
  AuthUnavailableError,
  InvalidTokenError,
  MissingTenantError,
  TokenVerifier,
} from './token-verifier.js';

const tenantId = randomUUID();

describe('TokenVerifier', () => {
  let issuer: TestIssuer;
  let verifier: TokenVerifier;

  function verifierFor(overrides: Record<string, string> = {}) {
    const env = parseEnv({
      DATABASE_URL: 'postgres://unused@localhost/unused',
      OIDC_ISSUER: issuer.issuer,
      OIDC_AUDIENCE: TEST_AUDIENCE,
      ...overrides,
    });
    return new TokenVerifier(env, new OidcDiscovery(env));
  }

  beforeAll(async () => {
    issuer = await TestIssuer.start();
  });

  beforeEach(() => {
    verifier = verifierFor();
  });

  afterAll(() => issuer.close());

  it('accepts a valid token and returns who is calling, for which tenant', async () => {
    const token = await issuer.issue(tenantId, {
      claims: { sub: 'user-1', scope: 'openid projects:read' },
    });

    await expect(verifier.verify(token)).resolves.toMatchObject({
      subject: 'user-1',
      tenantId,
      clientId: 'test-client',
      scopes: ['openid', 'projects:read'],
    });
  });

  describe('a valid signature is not enough', () => {
    it('rejects a token minted for another API (wrong audience)', async () => {
      const token = await issuer.issue(tenantId, {
        claims: { aud: 'billing-api' },
      });

      await expect(verifier.verify(token)).rejects.toThrow(InvalidTokenError);
    });

    it('rejects a token that claims another issuer', async () => {
      const token = await issuer.issue(tenantId, {
        claims: { iss: 'https://login.attacker.example/realms/test' },
      });

      await expect(verifier.verify(token)).rejects.toThrow(InvalidTokenError);
    });

    it('rejects an expired token', async () => {
      const token = await issuer.issue(tenantId, { expiresIn: '-1m' });

      await expect(verifier.verify(token)).rejects.toThrow(InvalidTokenError);
    });

    it('rejects a token without a subject', async () => {
      const token = await issuer.issue(tenantId, {
        claims: { sub: undefined },
      });

      await expect(verifier.verify(token)).rejects.toThrow(InvalidTokenError);
    });
  });

  describe('forged tokens', () => {
    it('rejects a token signed with a key the issuer never published', async () => {
      const token = await issuer.issue(tenantId, {
        signWith: await createSigningKey(),
      });

      await expect(verifier.verify(token)).rejects.toThrow(InvalidTokenError);
    });

    it('rejects an unsigned token (alg: none)', async () => {
      const token = new UnsecuredJWT({
        iss: issuer.issuer,
        aud: TEST_AUDIENCE,
        sub: 'user-1',
        tenant_id: tenantId,
      })
        .setExpirationTime('5m')
        .encode();

      await expect(verifier.verify(token)).rejects.toThrow(InvalidTokenError);
    });

    it('rejects HS256 signed with the public key as the secret (key confusion)', async () => {
      const response = await fetch(`${issuer.issuer}/certs`);
      const { keys } = (await response.json()) as { keys: [{ kid: string }] };
      const publicKey = await importJWK(keys[0], 'RS256');
      const publicPem = await exportSPKI(publicKey as CryptoKey);

      const token = await new SignJWT({
        iss: issuer.issuer,
        aud: TEST_AUDIENCE,
        sub: 'user-1',
        tenant_id: tenantId,
      })
        .setProtectedHeader({ alg: 'HS256', kid: keys[0].kid })
        .setExpirationTime('5m')
        .sign(new TextEncoder().encode(publicPem));

      await expect(verifier.verify(token)).rejects.toThrow(InvalidTokenError);
    });
  });

  describe('the tenant claim', () => {
    it('refuses a token with no tenant', async () => {
      const token = await issuer.issue(tenantId, {
        claims: { tenant_id: undefined },
      });

      await expect(verifier.verify(token)).rejects.toThrow(MissingTenantError);
    });

    it('refuses a tenant that is not a UUID', async () => {
      const token = await issuer.issue('acme', {});

      await expect(verifier.verify(token)).rejects.toThrow(MissingTenantError);
    });

    it('reads the tenant from the configured claim name', async () => {
      const custom = verifierFor({ OIDC_TENANT_CLAIM: 'org_id' });
      const token = await issuer.issue(tenantId, {
        claims: { tenant_id: undefined, org_id: tenantId },
      });

      await expect(custom.verify(token)).resolves.toMatchObject({ tenantId });
    });
  });

  describe('key rotation', () => {
    afterEach(() => vi.useRealTimers());

    it('picks up a new signing key without a restart', async () => {
      const before = await issuer.issue(tenantId);
      await verifier.verify(before);
      await issuer.rotateKeys();

      // Refetches are rate-limited to one per 30 s (see keySet()).
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(Date.now() + 31_000);
      const after = await issuer.issue(tenantId);

      await expect(verifier.verify(after)).resolves.toMatchObject({ tenantId });
      await expect(verifier.verify(before)).rejects.toThrow(InvalidTokenError);
    });

    it('rejects a brand-new key inside the 30 s refetch cooldown', async () => {
      // The price of the cooldown: an identity provider must publish a new
      // key before it signs with it. Keycloak does, with passive keys.
      await verifier.verify(await issuer.issue(tenantId));
      await issuer.rotateKeys();

      await expect(
        verifier.verify(await issuer.issue(tenantId)),
      ).rejects.toThrow(InvalidTokenError);
    });
  });

  describe('when the identity provider is the problem', () => {
    it('reports a discovery document for another issuer as unavailable, not as a bad token', async () => {
      const misconfigured = verifierFor({
        OIDC_ISSUER: 'https://login.example.com/realms/test',
        OIDC_DISCOVERY_URL: issuer.discoveryUrl,
      });
      const token = await issuer.issue(tenantId);

      await expect(misconfigured.verify(token)).rejects.toThrow(
        AuthUnavailableError,
      );
    });

    it('reports an unreachable identity provider as unavailable', async () => {
      const unreachable = verifierFor({
        OIDC_DISCOVERY_URL:
          'http://127.0.0.1:1/.well-known/openid-configuration',
      });
      const token = await issuer.issue(tenantId);

      await expect(unreachable.verify(token)).rejects.toThrow(
        AuthUnavailableError,
      );
    });
  });
});
