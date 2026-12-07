import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import { InjectEnv } from '../config/config.module.js';
import type { Env } from '../config/env.js';

const metadataSchema = z.object({
  issuer: z.string(),
  jwks_uri: z.url(),
});

export type OidcMetadata = z.infer<typeof metadataSchema>;

/**
 * Fetches the identity provider's discovery document once and remembers it.
 * A failed fetch is not remembered, so the next request tries again.
 */
@Injectable()
export class OidcDiscovery {
  private pending: Promise<OidcMetadata> | undefined;

  constructor(@InjectEnv() private readonly env: Env) {}

  metadata(): Promise<OidcMetadata> {
    this.pending ??= this.fetchMetadata().catch((error: unknown) => {
      this.pending = undefined;
      throw error;
    });
    return this.pending;
  }

  private async fetchMetadata(): Promise<OidcMetadata> {
    const url =
      this.env.OIDC_DISCOVERY_URL ??
      `${this.env.OIDC_ISSUER}/.well-known/openid-configuration`;
    const response = await fetch(url, {
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(5_000),
    });
    if (!response.ok) {
      throw new Error(`OIDC discovery at ${url} answered ${response.status}`);
    }
    const metadata = metadataSchema.parse(await response.json());

    // OpenID Connect Discovery requires the document's issuer to equal the
    // issuer we asked about. A mismatch means the wrong realm or a
    // misconfigured proxy; trusting its keys anyway would be a mistake.
    if (metadata.issuer !== this.env.OIDC_ISSUER) {
      throw new Error(
        `OIDC discovery at ${url} describes issuer ${metadata.issuer}, but OIDC_ISSUER is ${this.env.OIDC_ISSUER}`,
      );
    }
    return metadata;
  }
}
