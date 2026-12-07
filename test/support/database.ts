import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import pg from 'pg';
import { inject } from 'vitest';
import { runMigrations } from '../../src/db/migrations.js';

const MIGRATIONS = join(import.meta.dirname, '../../drizzle');

export interface TestDatabase {
  /**
   * The API's connection: a login role that is a member of app_rw, owns
   * nothing and can't bypass row-level security. Use this one for the app,
   * so RLS stays on in tests exactly as in production.
   */
  appUrl: string;
  /** The owner's connection, for migrations and test setup only. */
  ownerUrl: string;
  stop(): Promise<void>;
}

/**
 * A fresh, migrated database for one test file, in the Postgres that
 * global-setup.ts started (or the one in TEST_DATABASE_URL). Dropped again by
 * `stop()`, together with its login role.
 */
export async function startTestDatabase(): Promise<TestDatabase> {
  const adminUrl = inject('adminDatabaseUrl');

  const suffix = randomUUID().replaceAll('-', '');
  const name = `test_${suffix}`;
  await withClient(adminUrl, (c) => c.query(`create database ${name}`));
  const ownerUrl = withDatabaseName(adminUrl, name);
  await runMigrations(ownerUrl, MIGRATIONS);

  // Roles are cluster-wide, so each test database gets its own login role.
  // In production, whoever provisions the database creates this role (see
  // docker/postgres/init/); migrations only grant privileges to app_rw.
  const appRole = `app_api_${suffix}`;
  const appPassword = randomUUID();
  await withClient(ownerUrl, (c) =>
    c.query(
      `create role ${appRole} login password '${appPassword}' in role app_rw`,
    ),
  );
  const appUrl = withCredentials(ownerUrl, appRole, appPassword);

  return {
    appUrl,
    ownerUrl,
    async stop() {
      await withClient(adminUrl, async (c) => {
        await c.query(`drop database ${name} with (force)`);
        await c.query(`drop role ${appRole}`);
      });
    },
  };
}

export async function withClient<T>(
  url: string,
  fn: (client: pg.Client) => Promise<T>,
): Promise<T> {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end();
  }
}

function withDatabaseName(url: string, name: string): string {
  const parsed = new URL(url);
  parsed.pathname = `/${name}`;
  return parsed.toString();
}

function withCredentials(url: string, user: string, password: string): string {
  const parsed = new URL(url);
  parsed.username = user;
  parsed.password = password;
  return parsed.toString();
}
