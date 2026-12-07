import { z } from 'zod';
import { type Task, TASK_STATUSES } from '../db/schema.js';

export const createTaskBody = z.strictObject({
  title: z.string().trim().min(1).max(200),
  dueDate: z.iso.date().optional(),
});

export const updateTaskBody = z.strictObject({
  status: z.enum(TASK_STATUSES),
});

export const listTasksQuery = z.strictObject({
  status: z.enum(TASK_STATUSES).optional(),
});

export function presentTask(task: Task) {
  return {
    id: task.id,
    projectId: task.projectId,
    title: task.title,
    status: task.status,
    dueDate: task.dueDate,
    createdAt: task.createdAt.toISOString(),
    updatedAt: task.updatedAt.toISOString(),
  };
}
