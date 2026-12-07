import { PostgreSqlContainer } from '@testcontainers/postgresql';
import type { TestProject } from 'vitest/node';

export const POSTGRES_IMAGE = 'postgres:18-alpine';

declare module 'vitest' {
  export interface ProvidedContext {
    /** Admin URL of the Postgres server every test file creates its database in. */
    adminDatabaseUrl: string;
  }
}

/**
 * Runs once per `vitest` run, before any integration test file. One Postgres
 * for the whole run (each file still gets its own database in it) instead of
 * one container per file: starting Postgres is the slow part.
 */
export default async function setup(project: TestProject) {
  const external = process.env.TEST_DATABASE_URL;
  if (external) {
    project.provide('adminDatabaseUrl', external);
    return;
  }

  const container = await new PostgreSqlContainer(POSTGRES_IMAGE)
    .start()
    .catch((error: unknown) => {
      throw new Error(
        'Integration tests need a Postgres 18. Start Docker so Testcontainers ' +
          'can run one, or set TEST_DATABASE_URL to the admin URL of a Postgres ' +
          `you already run.\nTestcontainers said: ${String(error)}`,
      );
    });
  project.provide('adminDatabaseUrl', container.getConnectionUri());

  return async () => {
    await container.stop();
  };
}
