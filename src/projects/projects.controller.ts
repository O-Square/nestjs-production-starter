import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { CurrentTenant } from '../auth/decorators.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import type { TenantId } from '../tenancy/tenant-id.js';
import {
  createProjectBody,
  presentProject,
  uuidParam,
} from './projects.http.js';
import { ProjectsService } from './projects.service.js';
import type { z } from 'zod';

@Controller('projects')
export class ProjectsController {
  constructor(private readonly projects: ProjectsService) {}

  @Get()
  async list(@CurrentTenant() tenantId: TenantId) {
    return (await this.projects.list(tenantId)).map(presentProject);
  }

  @Post()
  async create(
    @CurrentTenant() tenantId: TenantId,
    @Body(new ZodValidationPipe(createProjectBody))
    body: z.infer<typeof createProjectBody>,
  ) {
    return presentProject(await this.projects.create(tenantId, body));
  }

  @Get(':projectId')
  async get(
    @CurrentTenant() tenantId: TenantId,
    @Param('projectId', new ZodValidationPipe(uuidParam)) projectId: string,
  ) {
    return presentProject(await this.projects.get(tenantId, projectId));
  }
}
