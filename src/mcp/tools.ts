import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { ConflictError, NotFoundError } from '../common/errors.js';
import {
  OPEN_TASK_STATUSES,
  type Project,
  type Task,
  TASK_STATUSES,
} from '../db/schema.js';
import { ProjectsService } from '../projects/projects.service.js';
import { createTaskBody } from '../tasks/tasks.http.js';
import { TasksService } from '../tasks/tasks.service.js';
import { isTenantId, type TenantId } from '../tenancy/tenant-id.js';

export interface ToolServices {
  projects: ProjectsService;
  tasks: TasksService;
}

/**
 * Three tools shaped around what a user asks, not around the REST endpoints:
 * "what's on my plate?", "add this to project X", "mark that done".
 *
 * They stay thin: parse the input, call an existing service, format the
 * answer as short text a model can read and quote. No business rules live
 * here, and no tool takes a tenant: it comes from the verified token, through
 * the transport's authInfo.
 */
export function registerTools(server: McpServer, services: ToolServices) {
  server.registerTool(
    'find_tasks',
    {
      title: 'Find tasks',
      description:
        'Lists the signed-in user’s projects and their tasks. Use it to answer ' +
        '"what’s open?", "what’s left in project X?" or "what did we finish?", ' +
        'and to look up project and task ids before calling create_task or ' +
        'update_task_status. By default it shows open tasks (to do and in ' +
        'progress) in every project; projects with no matching tasks are ' +
        'still listed, so their ids are available.',
      inputSchema: {
        project_id: z
          .uuid()
          .optional()
          .describe('Only this project. Omit to see all projects.'),
        status: z
          .enum(['open', ...TASK_STATUSES, 'all'])
          .default('open')
          .describe(
            '"open" (to do and in progress, the default), one exact status, or "all".',
          ),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    (input, extra) =>
      run(async () => {
        const tenantId = tenantOf(extra);
        const status =
          input.status === 'open'
            ? OPEN_TASK_STATUSES
            : input.status === 'all'
              ? undefined
              : input.status;
        const projects = input.project_id
          ? [await services.projects.get(tenantId, input.project_id)]
          : await services.projects.list(tenantId);
        const tasks = await services.tasks.list(tenantId, {
          projectId: input.project_id,
          status,
        });
        return formatOverview(projects, tasks, input.status);
      }),
  );

  server.registerTool(
    'create_task',
    {
      title: 'Create a task',
      description:
        'Adds a task to one of the user’s projects. Needs the project’s id: ' +
        'call find_tasks first if you only know its name. The task starts as ' +
        '"todo". Returns the new task’s id.',
      inputSchema: {
        project_id: z
          .uuid()
          .describe('The project to add the task to, as shown by find_tasks.'),
        title: createTaskBody.shape.title.describe(
          'What needs doing, in a few words.',
        ),
        due_date: createTaskBody.shape.dueDate.describe(
          'Optional due date, YYYY-MM-DD.',
        ),
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    (input, extra) =>
      run(async () => {
        const tenantId = tenantOf(extra);
        const project = await services.projects.get(tenantId, input.project_id);
        const task = await services.tasks.create(tenantId, {
          projectId: project.id,
          title: input.title,
          dueDate: input.due_date,
        });
        return `Added "${task.title}" to ${project.name}: ${describeTask(task)}.`;
      }),
  );

  server.registerTool(
    'update_task_status',
    {
      title: 'Update a task’s status',
      description:
        'Moves a task to "todo", "in_progress" or "done", for example when the ' +
        'user says they started or finished something. Needs the task’s id: ' +
        'call find_tasks first if you only know its title. Setting the status ' +
        'a task already has is harmless.',
      inputSchema: {
        task_id: z.uuid().describe('The task, as shown by find_tasks.'),
        status: z.enum(TASK_STATUSES).describe('The new status.'),
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    (input, extra) =>
      run(async () => {
        const task = await services.tasks.updateStatus(
          tenantOf(extra),
          input.task_id,
          input.status,
        );
        return `"${task.title}" is now ${task.status}.`;
      }),
  );
}

interface ToolExtra {
  authInfo?: { extra?: Record<string, unknown> };
}

/** The tenant from the verified token. Never from the tool's arguments. */
function tenantOf(extra: ToolExtra): TenantId {
  const tenantId = extra.authInfo?.extra?.tenantId;
  // The auth guard runs before the transport, so this only fails on a bug.
  if (!isTenantId(tenantId)) throw new Error('No tenant on the MCP request');
  return tenantId;
}

/**
 * Turns the outcome into a tool result. Domain errors are answers the model
 * can act on ("Project not found"); anything else becomes a generic error so
 * database messages and stack traces never reach the model.
 */
async function run(work: () => Promise<string>): Promise<CallToolResult> {
  try {
    return { content: [{ type: 'text', text: await work() }] };
  } catch (error) {
    const message =
      error instanceof NotFoundError || error instanceof ConflictError
        ? error.message
        : 'Something went wrong on the server. Try again later.';
    return { isError: true, content: [{ type: 'text', text: message }] };
  }
}

function describeTask(task: Task): string {
  const due = task.dueDate ? `, due ${task.dueDate}` : '';
  return `${task.status}${due} (task ${task.id})`;
}

function formatOverview(
  projects: Project[],
  tasks: Task[],
  status: string,
): string {
  if (projects.length === 0) return 'No projects yet.';
  const which = status === 'all' ? '' : `${status.replace('_', ' ')} `;
  const lines = [
    `${projects.length} project(s), ${tasks.length} ${which}task(s).`,
  ];
  for (const project of projects) {
    lines.push('', `${project.name} (project ${project.id})`);
    const own = tasks.filter((task) => task.projectId === project.id);
    if (own.length === 0) lines.push(`- no ${which}tasks`);
    for (const task of own)
      lines.push(`- ${task.title}: ${describeTask(task)}`);
  }
  return lines.join('\n');
}
