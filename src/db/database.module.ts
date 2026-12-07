import {
  Global,
  Logger,
  Module,
  type OnApplicationShutdown,
  type OnModuleInit,
} from '@nestjs/common';
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { ENV } from '../config/config.module.js';
import type { Env } from '../config/env.js';
import { DB, type Database, InjectPool, PG_POOL } from './db.tokens.js';
import * as schema from './schema.js';
import { TenantDatabase } from './tenant-database.js';

@Global()
@Module({
  providers: [
    {
      provide: PG_POOL,
      inject: [ENV],
      useFactory: (env: Env) => {
        const pool = new pg.Pool({
          connectionString: env.DATABASE_URL,
          max: env.DATABASE_POOL_MAX,
          connectionTimeoutMillis: 5_000,
          application_name: 'nestjs-production-starter',
        });
        // An idle client that loses its connection (a database restart, a
        // failover) emits 'error' on the pool. Without a listener, Node
        // treats it as unhandled and the whole process exits.
        const logger = new Logger('PgPool');
        pool.on('error', (error) =>
          logger.error(`Idle database client error: ${error.message}`),
        );
        return pool;
      },
    },
    {
      provide: DB,
      inject: [PG_POOL],
      useFactory: (pool: pg.Pool): Database =>
        drizzle({ client: pool, schema }),
    },
    TenantDatabase,
  ],
  exports: [PG_POOL, DB, TenantDatabase],
})
export class DatabaseModule implements OnModuleInit, OnApplicationShutdown {
  constructor(@InjectPool() private readonly pool: pg.Pool) {}

  /**
   * Refuses to start when DATABASE_URL points at a role that row-level
   * security doesn't apply to. Pasting the admin URL into the API's config
   * is an easy mistake, and with it every tenant would see every row.
   */
  async onModuleInit() {
    const { rows } = await this.pool.query<{
      rolsuper: boolean;
      rolbypassrls: boolean;
    }>(
      `select rolsuper, rolbypassrls from pg_roles where rolname = current_user`,
    );
    const role = rows[0];
    if (!role || role.rolsuper || role.rolbypassrls) {
      throw new Error(
        'DATABASE_URL connects as a role that can bypass row-level security ' +
          '(a superuser or a BYPASSRLS role). Connect the API as its own role, ' +
          'a member of app_rw: see docker/postgres/init/.',
      );
    }
  }

  async onApplicationShutdown() {
    await this.pool.end();
  }
}
