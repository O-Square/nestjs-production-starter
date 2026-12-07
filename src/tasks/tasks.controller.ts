import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import type { z } from 'zod';
import { CurrentTenant } from '../auth/decorators.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { uuidParam } from '../projects/projects.http.js';
import type { TenantId } from '../tenancy/tenant-id.js';
import {
  createTaskBody,
  listTasksQuery,
  presentTask,
  updateTaskBody,
} from './tasks.http.js';
import { TasksService } from './tasks.service.js';

const projectIdParam = new ZodValidationPipe(uuidParam);

@Controller()
export class TasksController {
  constructor(private readonly tasks: TasksService) {}

  @Get('projects/:projectId/tasks')
  async list(
    @CurrentTenant() tenantId: TenantId,
    @Param('projectId', projectIdParam) projectId: string,
    @Query(new ZodValidationPipe(listTasksQuery))
    query: z.infer<typeof listTasksQuery>,
  ) {
    const tasks = await this.tasks.list(tenantId, { projectId, ...query });
    return tasks.map(presentTask);
  }

  @Post('projects/:projectId/tasks')
  async create(
    @CurrentTenant() tenantId: TenantId,
    @Param('projectId', projectIdParam) projectId: string,
    @Body(new ZodValidationPipe(createTaskBody))
    body: z.infer<typeof createTaskBody>,
  ) {
    return presentTask(
      await this.tasks.create(tenantId, { projectId, ...body }),
    );
  }

  @Patch('tasks/:taskId')
  async updateStatus(
    @CurrentTenant() tenantId: TenantId,
    @Param('taskId', new ZodValidationPipe(uuidParam)) taskId: string,
    @Body(new ZodValidationPipe(updateTaskBody))
    body: z.infer<typeof updateTaskBody>,
  ) {
    return presentTask(
      await this.tasks.updateStatus(tenantId, taskId, body.status),
    );
  }
}
