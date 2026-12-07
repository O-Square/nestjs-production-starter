/**
 * The token from an `Authorization: Bearer <token>` header (RFC 6750).
 * Tokens in query strings are deliberately not accepted: URLs end up in
 * access logs, browser history and Referer headers.
 */
export function bearerToken(header: string | undefined): string | undefined {
  const match = /^Bearer +([A-Za-z0-9\-._~+/]+=*) *$/i.exec(header ?? '');
  return match?.[1];
}

/** A `WWW-Authenticate` challenge, so clients know how to authenticate. */
export function bearerChallenge(params: Record<string, string> = {}): string {
  const attributes = Object.entries({
    realm: 'nestjs-production-starter',
    ...params,
  }).map(([name, value]) => `${name}="${value.replaceAll('"', "'")}"`);
  return `Bearer ${attributes.join(', ')}`;
}
