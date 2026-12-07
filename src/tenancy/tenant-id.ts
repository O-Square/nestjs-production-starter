declare const brand: unique symbol;

/**
 * A tenant id that came from a verified access token.
 *
 * It is a branded string: every repository method asks for a TenantId, so
 * passing `req.params.tenantId` or any other plain string is a compile error.
 * Only the auth layer (and tests) call `toTenantId`, which keeps the places
 * that decide "who is the tenant" easy to find with one search.
 */
export type TenantId = string & { readonly [brand]: 'TenantId' };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isTenantId(value: unknown): value is TenantId {
  return typeof value === 'string' && UUID.test(value);
}

export function toTenantId(value: string): TenantId {
  if (!isTenantId(value)) throw new Error('A tenant id must be a UUID');
  return value;
}
