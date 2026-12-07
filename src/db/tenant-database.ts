import { Injectable } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import type { TenantId } from '../tenancy/tenant-id.js';
import { type Database, InjectDb } from './db.tokens.js';

export type TenantTransaction = Parameters<
  Parameters<Database['transaction']>[0]
>[0];

/**
 * The only way repositories reach tenant data. `run()` opens a transaction,
 * tells Postgres which tenant it serves, and hands the transaction to `work`.
 * Row-level security then limits every statement to that tenant.
 */
@Injectable()
export class TenantDatabase {
  constructor(@InjectDb() private readonly db: Database) {}

  run<T>(
    tenantId: TenantId,
    work: (tx: TenantTransaction) => Promise<T>,
  ): Promise<T> {
    return this.db.transaction(async (tx) => {
      // The third argument is the whole point. `true` scopes the setting to
      // this transaction. With `false` it would stay on the pooled
      // connection, and the next request to borrow it, for any tenant,
      // would run as this one.
      await tx.execute(
        sql`select set_config('app.tenant_id', ${tenantId}, true)`,
      );
      return work(tx);
    });
  }
}
