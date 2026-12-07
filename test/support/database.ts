import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import {
  PostgreSqlContainer,
  type StartedPostgreSqlContainer,
} from '@testcontainers/postgresql';
import pg from 'pg';
import { runMigrations } from '../../src/db/migrations.js';

export const POSTGRES_IMAGE = 'postgres:18-alpine';
const MIGRATIONS = join(import.meta.dirname, '../../drizzle');

export interface TestDatabase {
  /** URL of a fresh, fully migrated database. */
  url: string;
  stop(): Promise<void>;
}

/**
 * A real, migrated Postgres for one test file.
 *
 * By default it starts a throwaway container with Testcontainers. Set
 * TEST_DATABASE_URL to the admin URL of a Postgres 18 you already run and it
 * creates (then drops) a uniquely named database there instead.
 */
export async function startTestDatabase(): Promise<TestDatabase> {
  let container: StartedPostgreSqlContainer | undefined;
  let adminUrl = process.env.TEST_DATABASE_URL;
  if (!adminUrl) {
    container = await new PostgreSqlContainer(POSTGRES_IMAGE).start();
    adminUrl = container.getConnectionUri();
  }

  const name = `test_${randomUUID().replaceAll('-', '')}`;
  await withClient(adminUrl, (c) => c.query(`create database ${name}`));
  const url = withDatabaseName(adminUrl, name);
  await runMigrations(url, MIGRATIONS);

  return {
    url,
    async stop() {
      if (container) {
        await container.stop();
      } else {
        await withClient(adminUrl, (c) =>
          c.query(`drop database ${name} with (force)`),
        );
      }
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
