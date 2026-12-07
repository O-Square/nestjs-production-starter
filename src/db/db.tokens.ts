import { Inject } from '@nestjs/common';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type * as schema from './schema.js';

// Tokens live apart from DatabaseModule so that providers the module declares
// (TenantDatabase) can import them without a circular import. In ESM, a cycle
// leaves one side's class undefined while decorators run.
export const PG_POOL = Symbol('PG_POOL');
export const DB = Symbol('DB');
export type Database = NodePgDatabase<typeof schema>;
export const InjectDb = () => Inject(DB);
export const InjectPool = () => Inject(PG_POOL);
