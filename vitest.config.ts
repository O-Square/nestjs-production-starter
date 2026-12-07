import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          include: ['src/**/*.spec.ts'],
        },
      },
      {
        // Real Postgres: Testcontainers, or the server in TEST_DATABASE_URL.
        extends: true,
        test: {
          name: 'integration',
          include: ['test/**/*.int-spec.ts'],
          testTimeout: 30_000,
          hookTimeout: 120_000,
        },
      },
    ],
  },
});
