import { join } from 'node:path';
import { runMigrations } from './db/migrations.js';
import { InvalidEnvError, migrationEnvSchema, parseEnv } from './config/env.js';

/**
 * One-shot migration command: `node dist/migrate.js`. It runs as its own step
 * before the API starts (see docker-compose.yml), never inside the API, so
 * several replicas starting at once can't race to migrate.
 */
try {
  const env = parseEnv(process.env, migrationEnvSchema);
  await runMigrations(
    env.DATABASE_MIGRATION_URL,
    join(import.meta.dirname, '../drizzle'),
  );
  process.stdout.write('Migrations applied.\n');
} catch (error) {
  process.stderr.write(
    `${error instanceof InvalidEnvError ? error.message : String(error)}\n`,
  );
  process.exit(1);
}
