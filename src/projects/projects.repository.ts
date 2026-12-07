import { Injectable } from '@nestjs/common';
import { and, asc, eq } from 'drizzle-orm';
import { type Database, InjectDb } from '../db/database.module.js';
import { type Project, projects } from '../db/schema.js';
import type { TenantId } from '../tenancy/tenant-id.js';

/**
 * Every query filters on the tenant, and every method takes the tenant as its
 * first argument. Nothing in here can run without one.
 */
@Injectable()
export class ProjectsRepository {
  constructor(@InjectDb() private readonly db: Database) {}

  list(tenantId: TenantId): Promise<Project[]> {
    return this.db
      .select()
      .from(projects)
      .where(eq(projects.tenantId, tenantId))
      .orderBy(asc(projects.name));
  }

  async findById(tenantId: TenantId, id: string): Promise<Project | undefined> {
    const [project] = await this.db
      .select()
      .from(projects)
      .where(and(eq(projects.tenantId, tenantId), eq(projects.id, id)))
      .limit(1);
    return project;
  }

  async create(tenantId: TenantId, input: { name: string }): Promise<Project> {
    const [project] = await this.db
      .insert(projects)
      .values({ tenantId, name: input.name })
      .returning();
    return project!;
  }
}
