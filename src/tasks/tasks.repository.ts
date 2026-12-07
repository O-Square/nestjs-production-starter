import { Injectable } from '@nestjs/common';
import { and, asc, eq, sql, type SQL } from 'drizzle-orm';
import { type Database, InjectDb } from '../db/database.module.js';
import { type Task, type TaskStatus, tasks } from '../db/schema.js';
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

@Injectable()
export class TasksRepository {
  constructor(@InjectDb() private readonly db: Database) {}

  list(tenantId: TenantId, filter: TaskFilter = {}): Promise<Task[]> {
    const conditions: SQL[] = [eq(tasks.tenantId, tenantId)];
    if (filter.projectId)
      conditions.push(eq(tasks.projectId, filter.projectId));
    if (filter.status) conditions.push(eq(tasks.status, filter.status));

    return this.db
      .select()
      .from(tasks)
      .where(and(...conditions))
      .orderBy(asc(tasks.createdAt));
  }

  async findById(tenantId: TenantId, id: string): Promise<Task | undefined> {
    const [task] = await this.db
      .select()
      .from(tasks)
      .where(and(eq(tasks.tenantId, tenantId), eq(tasks.id, id)))
      .limit(1);
    return task;
  }

  async create(tenantId: TenantId, input: NewTask): Promise<Task> {
    const [task] = await this.db
      .insert(tasks)
      .values({ tenantId, ...input })
      .returning();
    return task!;
  }

  async updateStatus(
    tenantId: TenantId,
    id: string,
    status: TaskStatus,
  ): Promise<Task | undefined> {
    const [task] = await this.db
      .update(tasks)
      .set({ status, updatedAt: sql`now()` })
      .where(and(eq(tasks.tenantId, tenantId), eq(tasks.id, id)))
      .returning();
    return task;
  }
}
