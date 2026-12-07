import { defineConfig } from 'drizzle-kit';

// Used only to generate migrations (`pnpm db:generate`). Applying them is
// done by src/migrate.ts, so production needs no drizzle-kit.
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema.ts',
  out: './drizzle',
});
