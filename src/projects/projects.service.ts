import { Injectable } from '@nestjs/common';
import { ConflictError, NotFoundError } from '../common/errors.js';
import { PG_UNIQUE_VIOLATION, pgErrorCode } from '../db/pg-errors.js';
import type { Project } from '../db/schema.js';
import type { TenantId } from '../tenancy/tenant-id.js';
import { ProjectsRepository } from './projects.repository.js';

@Injectable()
export class ProjectsService {
  constructor(private readonly projects: ProjectsRepository) {}

  list(tenantId: TenantId): Promise<Project[]> {
    return this.projects.list(tenantId);
  }

  async get(tenantId: TenantId, id: string): Promise<Project> {
    const project = await this.projects.findById(tenantId, id);
    // Another tenant's project is "not found", never "forbidden": a 403
    // would confirm that the id exists.
    if (!project) throw new NotFoundError('Project not found');
    return project;
  }

  async create(tenantId: TenantId, input: { name: string }): Promise<Project> {
    try {
      return await this.projects.create(tenantId, input);
    } catch (error) {
      if (pgErrorCode(error) === PG_UNIQUE_VIOLATION) {
        throw new ConflictError(
          `A project named "${input.name}" already exists`,
        );
      }
      throw error;
    }
  }
}
