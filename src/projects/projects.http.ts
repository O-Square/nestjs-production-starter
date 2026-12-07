import { z } from 'zod';
import type { Project } from '../db/schema.js';

// Strict objects: unknown keys are an error, not silently dropped. A client
// sending `tenantId` learns at once that the API decides the tenant.
export const createProjectBody = z.strictObject({
  name: z.string().trim().min(1).max(120),
});

export const uuidParam = z.uuid();

/** What the API returns for a project: no tenant id, no internal columns. */
export function presentProject(project: Project) {
  return {
    id: project.id,
    name: project.name,
    createdAt: project.createdAt.toISOString(),
  };
}
