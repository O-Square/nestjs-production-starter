import { randomUUID } from 'node:crypto';
import { Test, type TestingModule } from '@nestjs/testing';
import { eq } from 'drizzle-orm';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ConfigModule } from '../src/config/config.module.js';
import { DatabaseModule } from '../src/db/database.module.js';
import { pgErrorCode } from '../src/db/pg-errors.js';
import { projects, tasks } from '../src/db/schema.js';
import { TenantDatabase } from '../src/db/tenant-database.js';
import { toTenantId } from '../src/tenancy/tenant-id.js';
import {
  startTestDatabase,
  type TestDatabase,
  withClient,
} from './support/database.js';
import { testEnv } from './support/env.js';

const PG_INSUFFICIENT_PRIVILEGE = '42501';

const tenantA = toTenantId(randomUUID());
const tenantB = toTenantId(randomUUID());

/**
 * The safety net under the repositories' tenant filters. These tests talk to
 * the database the way a buggy repository would: no WHERE clause, wrong
 * tenant ids, no tenant at all. Row-level security must hold anyway.
 */
describe('row-level security', () => {
  let db: TestDatabase;
  let moduleRef: TestingModule;
  let tenantDb: TenantDatabase;
  let bTaskId: string;

  beforeAll(async () => {
    db = await startTestDatabase();
    moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot(testEnv({ DATABASE_URL: db.appUrl })),
        DatabaseModule,
      ],
    }).compile();
    await moduleRef.init();
    tenantDb = moduleRef.get(TenantDatabase);

    // Seed as the owner, which bypasses RLS: one project per tenant, and a
    // task in B's project.
    bTaskId = await withClient(db.ownerUrl, async (c) => {
      await c.query(
        `insert into projects (tenant_id, name) values ($1, 'A project'), ($2, 'B project')`,
        [tenantA, tenantB],
      );
      const { rows } = await c.query<{ id: string }>(
        `insert into tasks (tenant_id, project_id, title)
         select tenant_id, id, 'B task' from projects where tenant_id = $1
         returning id`,
        [tenantB],
      );
      return rows[0]!.id;
    });
  });

  afterAll(async () => {
    await moduleRef?.close();
    await db?.stop();
  });

  it('shows a tenant only its own rows, even without a WHERE clause', async () => {
    const visible = await tenantDb.run(tenantA, (tx) =>
      tx.select().from(projects),
    );

    expect(visible.map((p) => p.name)).toEqual(['A project']);
  });

  it('refuses to insert a row for another tenant', async () => {
    const error = await tenantDb
      .run(tenantA, (tx) =>
        tx.insert(projects).values({ tenantId: tenantB, name: 'Planted' }),
      )
      .catch((e: unknown) => e);

    expect(pgErrorCode(error)).toBe(PG_INSUFFICIENT_PRIVILEGE);
  });

  it('cannot update another tenant’s row, even by its exact id', async () => {
    const updated = await tenantDb.run(tenantA, (tx) =>
      tx
        .update(tasks)
        .set({ status: 'done' })
        .where(eq(tasks.id, bTaskId))
        .returning(),
    );

    expect(updated).toEqual([]);
    const { rows } = await withClient(db.ownerUrl, (c) =>
      c.query(`select status from tasks where id = $1`, [bTaskId]),
    );
    expect(rows[0].status).toBe('todo');
  });

  describe('without a tenant', () => {
    it('sees no rows at all', async () => {
      const { rows } = await withClient(db.appUrl, (c) =>
        c.query(`select count(*)::int as count from projects`),
      );

      expect(rows[0].count).toBe(0);
    });

    it('cannot insert', async () => {
      const error = await withClient(db.appUrl, (c) =>
        c.query(`insert into projects (tenant_id, name) values ($1, 'x')`, [
          tenantA,
        ]),
      ).catch((e: unknown) => e);

      expect(pgErrorCode(error)).toBe(PG_INSUFFICIENT_PRIVILEGE);
    });
  });

  it('does not leak the tenant to the next transaction on the same connection', async () => {
    // One connection, so the second query is guaranteed to reuse it, the way
    // a pooled connection serves the next request.
    const pool = new pg.Pool({ connectionString: db.appUrl, max: 1 });
    try {
      const client = await pool.connect();
      await client.query('begin');
      await client.query(`select set_config('app.tenant_id', $1, true)`, [
        tenantA,
      ]);
      await client.query('commit');
      client.release();

      const { rows } = await pool.query(
        `select count(*)::int as count from projects`,
      );
      expect(rows[0].count).toBe(0);
    } finally {
      await pool.end();
    }
  });

  it('does not let the API’s role switch row-level security off', async () => {
    const error = await withClient(db.appUrl, (c) =>
      c.query(`alter table projects disable row level security`),
    ).catch((e: unknown) => e);

    expect(pgErrorCode(error)).toBe(PG_INSUFFICIENT_PRIVILEGE);
  });

  it('refuses to start when the API connects as a role that bypasses RLS', async () => {
    const unsafe = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot(testEnv({ DATABASE_URL: db.ownerUrl })),
        DatabaseModule,
      ],
    }).compile();

    await expect(unsafe.init()).rejects.toThrow(/bypass row-level security/);
    await unsafe.close();
  });
});
