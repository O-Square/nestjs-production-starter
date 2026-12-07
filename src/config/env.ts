import { z } from 'zod';

function postgresUrl() {
  return z.url({
    protocol: /^postgres(ql)?$/,
    error: (issue) =>
      issue.input === undefined
        ? 'is required'
        : 'must be a postgres:// or postgresql:// URL',
  });
}

// Asymmetric algorithms only. 'none' and the HMAC family (HS256...) are not
// even configurable: with HS256 the "secret" could be the IdP's public key.
const ASYMMETRIC_ALGORITHMS = [
  'RS256',
  'RS384',
  'RS512',
  'PS256',
  'PS384',
  'PS512',
  'ES256',
  'ES384',
  'ES512',
  'EdDSA',
] as const;

/**
 * Every setting the app reads, in one place. The app validates this once at
 * boot and refuses to start when something is wrong: a missing variable should
 * crash the deploy, not the first request that happens to need it.
 */
export const envSchema = z.object({
  NODE_ENV: z
    .enum(['development', 'test', 'production'])
    .default('development'),
  PORT: z.coerce.number().int().min(1).max(65_535).default(3000),
  LOG_LEVEL: z
    .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
    .default('info'),
  // The API's own role: a member of app_rw, never the owner or a superuser.
  DATABASE_URL: postgresUrl(),
  DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(100).default(10),

  // The `iss` claim tokens must carry, exactly: no trailing slash unless the
  // identity provider puts one there.
  OIDC_ISSUER: z.url({ protocol: /^https?$/ }),
  // The `aud` claim tokens must carry: this API's name at the identity
  // provider. A token minted for another API is rejected even though its
  // signature is valid.
  OIDC_AUDIENCE: z.string().min(1),
  // Where to fetch the discovery document, when the API reaches the identity
  // provider at a different address than the public issuer (inside Docker).
  OIDC_DISCOVERY_URL: z.url({ protocol: /^https?$/ }).optional(),
  OIDC_TENANT_CLAIM: z.string().min(1).default('tenant_id'),
  OIDC_ALGORITHMS: z
    .string()
    .default('RS256')
    .transform((value) => value.split(',').map((alg) => alg.trim()))
    .pipe(z.array(z.enum(ASYMMETRIC_ALGORITHMS)).min(1)),

  // Where clients reach this API. MCP clients use it to find the
  // authorization server (RFC 9728 protected resource metadata).
  PUBLIC_URL: z
    .url({ protocol: /^https?$/ })
    .default('http://localhost:3000')
    .transform((url) => url.replace(/\/+$/, '')),
  // The optional MCP endpoint at /mcp. Off unless switched on.
  MCP_ENABLED: z.stringbool().default(false),
  // Browser origins allowed to call /mcp. Requests with any other Origin
  // header are refused (DNS rebinding protection). Desktop and CLI clients
  // send no Origin and are unaffected.
  MCP_ALLOWED_ORIGINS: z
    .string()
    .default('')
    .transform((value) =>
      value
        .split(',')
        .map((origin) => origin.trim())
        .filter(Boolean),
    ),
});

/**
 * What `node dist/migrate.js` needs: the table owner's connection, which the
 * API itself never gets (owners bypass row-level security).
 */
export const migrationEnvSchema = z.object({
  DATABASE_MIGRATION_URL: postgresUrl(),
});

export type Env = z.infer<typeof envSchema>;

export class InvalidEnvError extends Error {
  override name = 'InvalidEnvError';
}

/**
 * Parses raw environment variables into a typed, validated config object.
 * The error lists every problem at once and names the variable, never its
 * value, so a crash log can't leak a secret.
 */
export function parseEnv(raw: Record<string, string | undefined>): Env;
export function parseEnv<S extends z.ZodType>(
  raw: Record<string, string | undefined>,
  schema: S,
): z.infer<S>;
export function parseEnv(
  raw: Record<string, string | undefined>,
  schema: z.ZodType = envSchema,
): unknown {
  const result = schema.safeParse(raw);
  if (result.success) return result.data;

  const problems = result.error.issues
    .map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`)
    .join('\n');
  throw new InvalidEnvError(`Invalid environment configuration:\n${problems}`);
}
