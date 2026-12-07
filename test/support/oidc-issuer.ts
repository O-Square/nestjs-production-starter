import { randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import {
  type CryptoKey,
  exportJWK,
  generateKeyPair,
  type JWK,
  type JWTPayload,
  SignJWT,
} from 'jose';

export const TEST_AUDIENCE = 'projects-api';

interface SigningKey {
  kid: string;
  privateKey: CryptoKey;
  publicJwk: JWK;
}

export interface IssueOptions {
  /** Claims to add or override. Set a claim to undefined to drop it. */
  claims?: Record<string, unknown>;
  /** Expiry, as a jose time span ('5m', '-1m') or epoch seconds. */
  expiresIn?: string | number;
  /** Sign with a key the issuer does not publish (an attacker's key). */
  signWith?: SigningKey;
}

/**
 * A tiny OpenID provider for tests: it serves a discovery document and a
 * JWKS over real HTTP and signs tokens like Keycloak would. Tests then
 * exercise the same discovery, key fetching and rotation paths as production,
 * without a Keycloak container.
 */
export class TestIssuer {
  private keys: SigningKey[] = [];

  private constructor(
    private readonly server: Server,
    readonly issuer: string,
  ) {}

  static async start(): Promise<TestIssuer> {
    let instance: TestIssuer | undefined;
    const server = createServer((req, res) => {
      if (!instance) return res.writeHead(503).end();
      const body = instance.route(req.url ?? '/');
      if (!body) return res.writeHead(404).end();
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(body));
    });
    await new Promise<void>((resolve) =>
      server.listen(0, '127.0.0.1', resolve),
    );
    const { port } = server.address() as AddressInfo;
    instance = new TestIssuer(server, `http://127.0.0.1:${port}/realms/test`);
    await instance.rotateKeys();
    return instance;
  }

  get discoveryUrl(): string {
    return `${this.issuer}/.well-known/openid-configuration`;
  }

  /** Publishes a new signing key and retires the old one, like a key rotation. */
  async rotateKeys(): Promise<void> {
    this.keys = [await createSigningKey()];
  }

  /** A valid access token for a user in `tenantId`. */
  async issue(tenantId: string, options: IssueOptions = {}): Promise<string> {
    const key = options.signWith ?? this.keys[0]!;
    const payload: JWTPayload = {
      iss: this.issuer,
      aud: TEST_AUDIENCE,
      sub: randomUUID(),
      azp: 'test-client',
      scope: 'openid profile',
      tenant_id: tenantId,
      ...options.claims,
    };
    for (const [name, value] of Object.entries(payload)) {
      if (value === undefined) delete payload[name];
    }
    return new SignJWT(payload)
      .setProtectedHeader({ alg: 'RS256', kid: key.kid, typ: 'JWT' })
      .setIssuedAt()
      .setExpirationTime(options.expiresIn ?? '5m')
      .sign(key.privateKey);
  }

  close(): Promise<void> {
    return new Promise((resolve, reject) =>
      this.server.close((error) => (error ? reject(error) : resolve())),
    );
  }

  private route(url: string): unknown {
    const path = new URL(url, this.issuer).pathname;
    if (path.endsWith('/.well-known/openid-configuration')) {
      return { issuer: this.issuer, jwks_uri: `${this.issuer}/certs` };
    }
    if (path.endsWith('/certs')) {
      return { keys: this.keys.map((key) => key.publicJwk) };
    }
    return undefined;
  }
}

/** A key pair nobody published: what an attacker would sign with. */
export async function createSigningKey(): Promise<SigningKey> {
  const { privateKey, publicKey } = await generateKeyPair('RS256');
  const kid = randomUUID();
  const publicJwk = {
    ...(await exportJWK(publicKey)),
    kid,
    alg: 'RS256',
    use: 'sig',
  };
  return { kid, privateKey, publicJwk };
}
