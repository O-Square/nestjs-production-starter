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
  DATABASE_URL: postgresUrl(),
  DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(100).default(10),
});

/** What `node dist/migrate.js` needs: a database, nothing else. */
export const migrationEnvSchema = z.object({
  DATABASE_URL: postgresUrl(),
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
