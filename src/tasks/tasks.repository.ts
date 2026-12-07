import { Injectable } from '@nestjs/common';
import { and, asc, eq, sql, type SQL } from 'drizzle-orm';
import { type Task, type TaskStatus, tasks } from '../db/schema.js';
import { TenantDatabase } from '../db/tenant-database.js';
import type { TenantId } from '../tenancy/tenant-id.js';

export interface TaskFilter {
  projectId?: string;
  status?: TaskStatus;
}

export interface NewTask {
  projectId: string;
  title: string;
  dueDate?: string | null;
}

/** Same rules as ProjectsRepository: explicit tenant filter, inside run(). */
@Injectable()
export class TasksRepository {
  constructor(private readonly db: TenantDatabase) {}

  list(tenantId: TenantId, filter: TaskFilter = {}): Promise<Task[]> {
    const conditions: SQL[] = [eq(tasks.tenantId, tenantId)];
    if (filter.projectId)
      conditions.push(eq(tasks.projectId, filter.projectId));
    if (filter.status) conditions.push(eq(tasks.status, filter.status));

    return this.db.run(tenantId, (tx) =>
      tx
        .select()
        .from(tasks)
        .where(and(...conditions))
        .orderBy(asc(tasks.createdAt)),
    );
  }

  findById(tenantId: TenantId, id: string): Promise<Task | undefined> {
    return this.db.run(tenantId, async (tx) => {
      const [task] = await tx
        .select()
        .from(tasks)
        .where(and(eq(tasks.tenantId, tenantId), eq(tasks.id, id)))
        .limit(1);
      return task;
    });
  }

  create(tenantId: TenantId, input: NewTask): Promise<Task> {
    return this.db.run(tenantId, async (tx) => {
      const [task] = await tx
        .insert(tasks)
        .values({ tenantId, ...input })
        .returning();
      return task!;
    });
  }

  updateStatus(
    tenantId: TenantId,
    id: string,
    status: TaskStatus,
  ): Promise<Task | undefined> {
    return this.db.run(tenantId, async (tx) => {
      const [task] = await tx
        .update(tasks)
        .set({ status, updatedAt: sql`now()` })
        .where(and(eq(tasks.tenantId, tenantId), eq(tasks.id, id)))
        .returning();
      return task;
    });
  }
}
