import { Injectable } from '@nestjs/common';
import { and, asc, eq } from 'drizzle-orm';
import { type Project, projects } from '../db/schema.js';
import { TenantDatabase } from '../db/tenant-database.js';
import type { TenantId } from '../tenancy/tenant-id.js';

/**
 * Tenant isolation twice: every query filters on the tenant explicitly, and
 * runs inside TenantDatabase.run(), where row-level security enforces the
 * same filter in Postgres. If one of the two is ever forgotten, the other
 * still holds.
 */
@Injectable()
export class ProjectsRepository {
  constructor(private readonly db: TenantDatabase) {}

  list(tenantId: TenantId): Promise<Project[]> {
    return this.db.run(tenantId, (tx) =>
      tx
        .select()
        .from(projects)
        .where(eq(projects.tenantId, tenantId))
        .orderBy(asc(projects.name)),
    );
  }

  findById(tenantId: TenantId, id: string): Promise<Project | undefined> {
    return this.db.run(tenantId, async (tx) => {
      const [project] = await tx
        .select()
        .from(projects)
        .where(and(eq(projects.tenantId, tenantId), eq(projects.id, id)))
        .limit(1);
      return project;
    });
  }

  create(tenantId: TenantId, input: { name: string }): Promise<Project> {
    return this.db.run(tenantId, async (tx) => {
      const [project] = await tx
        .insert(projects)
        .values({ tenantId, name: input.name })
        .returning();
      return project!;
    });
  }
}
