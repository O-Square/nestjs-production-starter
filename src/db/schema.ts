import { sql } from 'drizzle-orm';
import {
  date,
  foreignKey,
  index,
  pgEnum,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';

// uuidv7() is built into Postgres 18: time-ordered ids keep index inserts
// at the end of the B-tree instead of scattering them like random v4 ids.
const id = () =>
  uuid('id')
    .primaryKey()
    .default(sql`uuidv7()`);

const createdAt = () =>
  timestamp('created_at', { withTimezone: true }).notNull().defaultNow();

export const projects = pgTable(
  'projects',
  {
    id: id(),
    // The tenant lives in the identity provider, not in a table here: this is
    // the tenant id from the verified access token.
    tenantId: uuid('tenant_id').notNull(),
    name: text('name').notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    // Unique per tenant, not globally. A global unique constraint would tell
    // tenant A that tenant B already has a project called "Launch".
    unique('projects_tenant_name_key').on(t.tenantId, t.name),
    // Lets tasks reference (tenant_id, id), see below.
    unique('projects_tenant_id_key').on(t.tenantId, t.id),
  ],
);

export const taskStatus = pgEnum('task_status', [
  'todo',
  'in_progress',
  'done',
]);

export const tasks = pgTable(
  'tasks',
  {
    id: id(),
    tenantId: uuid('tenant_id').notNull(),
    projectId: uuid('project_id').notNull(),
    title: text('title').notNull(),
    status: taskStatus('status').notNull().default('todo'),
    // mode 'string' keeps dates as 'YYYY-MM-DD'. As Date objects they would
    // shift by a day depending on the server's time zone.
    dueDate: date('due_date', { mode: 'string' }),
    createdAt: createdAt(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    // The composite key makes it impossible for a task to point at another
    // tenant's project, whatever the application code does.
    foreignKey({
      name: 'tasks_project_fkey',
      columns: [t.tenantId, t.projectId],
      foreignColumns: [projects.tenantId, projects.id],
    }).onDelete('cascade'),
    index('tasks_tenant_project_status_idx').on(
      t.tenantId,
      t.projectId,
      t.status,
    ),
  ],
);

export type Project = typeof projects.$inferSelect;
export type Task = typeof tasks.$inferSelect;
export type TaskStatus = (typeof taskStatus.enumValues)[number];
export const TASK_STATUSES = taskStatus.enumValues;
/** Work that isn't finished yet. */
export const OPEN_TASK_STATUSES: readonly TaskStatus[] = [
  'todo',
  'in_progress',
];
