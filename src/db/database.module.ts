import {
  Global,
  Logger,
  Module,
  type OnApplicationShutdown,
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
export class DatabaseModule implements OnApplicationShutdown {
  constructor(@InjectPool() private readonly pool: pg.Pool) {}

  async onApplicationShutdown() {
    await this.pool.end();
  }
}
