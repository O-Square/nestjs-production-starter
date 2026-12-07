export const PG_UNIQUE_VIOLATION = '23505';
export const PG_FOREIGN_KEY_VIOLATION = '23503';

/**
 * The Postgres error code (SQLSTATE) behind an error, if there is one.
 * Drizzle wraps driver errors, so the code may sit one or two causes deep.
 */
export function pgErrorCode(error: unknown): string | undefined {
  let current: unknown = error;
  for (let depth = 0; depth < 3 && current; depth++) {
    if (
      typeof current === 'object' &&
      'code' in current &&
      typeof current.code === 'string'
    ) {
      return current.code;
    }
    current = (current as { cause?: unknown }).cause;
  }
  return undefined;
}
