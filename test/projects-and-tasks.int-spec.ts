import { randomUUID } from 'node:crypto';
import { Test, type TestingModule } from '@nestjs/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ConflictError, NotFoundError } from '../src/common/errors.js';
import { OPEN_TASK_STATUSES } from '../src/db/schema.js';
import { ConfigModule } from '../src/config/config.module.js';
import { DatabaseModule } from '../src/db/database.module.js';
import { PG_FOREIGN_KEY_VIOLATION, pgErrorCode } from '../src/db/pg-errors.js';
import { ProjectsModule } from '../src/projects/projects.module.js';
import { ProjectsService } from '../src/projects/projects.service.js';
import { TasksModule } from '../src/tasks/tasks.module.js';
import { TasksRepository } from '../src/tasks/tasks.repository.js';
import { TasksService } from '../src/tasks/tasks.service.js';
import { toTenantId } from '../src/tenancy/tenant-id.js';
import {
  startTestDatabase,
  type TestDatabase,
  withClient,
} from './support/database.js';
import { testEnv } from './support/env.js';

const tenantA = toTenantId(randomUUID());
const tenantB = toTenantId(randomUUID());

describe('projects and tasks against a real Postgres', () => {
  let db: TestDatabase;
  let moduleRef: TestingModule;
  let projects: ProjectsService;
  let tasks: TasksService;

  beforeAll(async () => {
    db = await startTestDatabase();
    moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot(testEnv({ DATABASE_URL: db.appUrl })),
        DatabaseModule,
        ProjectsModule,
        TasksModule,
      ],
    }).compile();
    await moduleRef.init();
    projects = moduleRef.get(ProjectsService);
    tasks = moduleRef.get(TasksService);
  });

  afterAll(async () => {
    await moduleRef?.close();
    await db?.stop();
  });

  describe('projects', () => {
    it('lists only the calling tenant’s projects, sorted by name', async () => {
      await projects.create(tenantA, { name: 'Website' });
      await projects.create(tenantA, { name: 'Billing' });
      await projects.create(tenantB, { name: 'Secret B project' });

      const names = (await projects.list(tenantA)).map((p) => p.name);

      expect(names).toEqual(['Billing', 'Website']);
    });

    it('treats another tenant’s project as not found', async () => {
      const bProject = await projects.create(tenantB, { name: 'Payroll' });

      await expect(projects.get(tenantA, bProject.id)).rejects.toThrow(
        NotFoundError,
      );
    });

    it('allows the same name in two tenants but not twice in one', async () => {
      await projects.create(tenantA, { name: 'Launch' });
      await projects.create(tenantB, { name: 'Launch' });

      await expect(
        projects.create(tenantA, { name: 'Launch' }),
      ).rejects.toThrow(ConflictError);
    });
  });

  describe('tasks', () => {
    it('creates tasks with a default status and keeps due dates as plain dates', async () => {
      const project = await projects.create(tenantA, { name: 'Mobile app' });

      const task = await tasks.create(tenantA, {
        projectId: project.id,
        title: 'Ship the login screen',
        dueDate: '2026-12-31',
      });

      expect(task).toMatchObject({
        tenantId: tenantA,
        projectId: project.id,
        status: 'todo',
        dueDate: '2026-12-31',
      });
    });

    it('filters by project and status', async () => {
      const project = await projects.create(tenantA, { name: 'Filters' });
      const first = await tasks.create(tenantA, {
        projectId: project.id,
        title: 'First',
      });
      await tasks.create(tenantA, { projectId: project.id, title: 'Second' });
      await tasks.updateStatus(tenantA, first.id, 'done');

      const done = await tasks.list(tenantA, {
        projectId: project.id,
        status: 'done',
      });

      expect(done.map((t) => t.title)).toEqual(['First']);
    });

    it('lists open tasks across all of a tenant’s projects', async () => {
      const tenant = toTenantId(randomUUID());
      const one = await projects.create(tenant, { name: 'One' });
      const two = await projects.create(tenant, { name: 'Two' });
      const started = await tasks.create(tenant, {
        projectId: one.id,
        title: 'Started',
      });
      const finished = await tasks.create(tenant, {
        projectId: two.id,
        title: 'Finished',
      });
      await tasks.create(tenant, { projectId: two.id, title: 'Not started' });
      await tasks.updateStatus(tenant, started.id, 'in_progress');
      await tasks.updateStatus(tenant, finished.id, 'done');

      const open = await tasks.list(tenant, { status: OPEN_TASK_STATUSES });

      expect(open.map((t) => t.title)).toEqual(['Started', 'Not started']);
    });

    it('bumps updatedAt when the status changes', async () => {
      const project = await projects.create(tenantA, { name: 'Timestamps' });
      const task = await tasks.create(tenantA, {
        projectId: project.id,
        title: 'Watch the clock',
      });
      // Backdate rather than sleep: JS dates have millisecond precision, so a
      // create and an update in the same millisecond would compare equal.
      await withClient(db.ownerUrl, (c) =>
        c.query(
          `update tasks set updated_at = now() - interval '1 hour' where id = $1`,
          [task.id],
        ),
      );

      const updated = await tasks.updateStatus(tenantA, task.id, 'in_progress');

      expect(updated.status).toBe('in_progress');
      expect(Date.now() - updated.updatedAt.getTime()).toBeLessThan(60_000);
    });

    it('refuses to add a task to another tenant’s project', async () => {
      const bProject = await projects.create(tenantB, { name: 'B only' });

      await expect(
        tasks.create(tenantA, { projectId: bProject.id, title: 'Sneaky' }),
      ).rejects.toThrow(NotFoundError);
    });

    it('is blocked by the composite foreign key even if the service check is skipped', async () => {
      const bProject = await projects.create(tenantB, { name: 'B again' });
      const repository = moduleRef.get(TasksRepository);

      const error: unknown = await repository
        .create(tenantA, { projectId: bProject.id, title: 'Straight to SQL' })
        .catch((e: unknown) => e);

      expect(pgErrorCode(error)).toBe(PG_FOREIGN_KEY_VIOLATION);
    });

    it('cannot change the status of another tenant’s task', async () => {
      const bProject = await projects.create(tenantB, { name: 'B tasks' });
      const bTask = await tasks.create(tenantB, {
        projectId: bProject.id,
        title: 'B’s task',
      });

      await expect(
        tasks.updateStatus(tenantA, bTask.id, 'done'),
      ).rejects.toThrow(NotFoundError);
      const [unchanged] = await tasks.list(tenantB, { projectId: bProject.id });
      expect(unchanged?.status).toBe('todo');
    });
  });
});
