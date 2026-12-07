import { Injectable } from '@nestjs/common';
import { NotFoundError } from '../common/errors.js';
import type { Task, TaskStatus } from '../db/schema.js';
import { ProjectsService } from '../projects/projects.service.js';
import type { TenantId } from '../tenancy/tenant-id.js';
import {
  type NewTask,
  type TaskFilter,
  TasksRepository,
} from './tasks.repository.js';

@Injectable()
export class TasksService {
  constructor(
    private readonly tasks: TasksRepository,
    private readonly projects: ProjectsService,
  ) {}

  async list(tenantId: TenantId, filter: TaskFilter = {}): Promise<Task[]> {
    // An unknown project is a 404, not an empty list: a typo in the id
    // shouldn't look like "this project has no tasks".
    if (filter.projectId) await this.projects.get(tenantId, filter.projectId);
    return this.tasks.list(tenantId, filter);
  }

  async create(tenantId: TenantId, input: NewTask): Promise<Task> {
    await this.projects.get(tenantId, input.projectId);
    return this.tasks.create(tenantId, input);
  }

  async updateStatus(
    tenantId: TenantId,
    id: string,
    status: TaskStatus,
  ): Promise<Task> {
    const task = await this.tasks.updateStatus(tenantId, id, status);
    if (!task) throw new NotFoundError('Task not found');
    return task;
  }
}
