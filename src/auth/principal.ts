import type { TenantId } from '../tenancy/tenant-id.js';

/** Who is calling, taken from a verified access token. */
export interface Principal {
  /** The user (or service account) id at the identity provider: `sub`. */
  subject: string;
  /** The tenant, from the tenant claim. The only source of tenant ids. */
  tenantId: TenantId;
  /** The OAuth client that obtained the token: `azp`. */
  clientId: string | undefined;
  scopes: string[];
  /** Expiry in epoch seconds: `exp`. */
  expiresAt: number;
  /** The raw token, for passing on to the MCP SDK. Never log it. */
  token: string;
}
