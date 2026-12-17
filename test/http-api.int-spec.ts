import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type ApiClient, startTestApp, type TestApp } from './support/app.js';

const tenantA = randomUUID();
const tenantB = randomUUID();

describe('HTTP API with token auth', () => {
  let t: TestApp;
  let alice: ApiClient;
  let bob: ApiClient;

  beforeAll(async () => {
    t = await startTestApp();
    alice = t.as(await t.issuer.issue(tenantA));
    bob = t.as(await t.issuer.issue(tenantB));
  });

  afterAll(() => t?.close());

  async function createProject(client: ApiClient, name: string) {
    const { body } = await client.post('/projects', { name }).expect(201);
    return body as { id: string; name: string };
  }

  describe('authentication', () => {
    it('does not advertise the framework', async () => {
      const response = await t.anonymous().get('/health').expect(200);

      expect(response.headers['x-powered-by']).toBeUndefined();
    });

    it('keeps the health endpoints public', async () => {
      await t.anonymous().get('/health').expect(200);
      await t.anonymous().get('/health/ready').expect(200);
    });

    it('answers 401 with a Bearer challenge when there is no token', async () => {
      const response = await t.anonymous().get('/projects').expect(401);

      expect(response.headers['www-authenticate']).toBe(
        'Bearer realm="nestjs-production-starter"',
      );
    });

    it('answers 401 for a validly signed token minted for another API', async () => {
      const token = await t.issuer.issue(tenantA, {
        claims: { aud: 'billing-api' },
      });

      const response = await t.as(token).get('/projects').expect(401);

      expect(response.headers['www-authenticate']).toContain(
        'error="invalid_token"',
      );
      // Why it failed stays in our logs.
      expect(JSON.stringify(response.body)).not.toMatch(/aud|audience/i);
    });

    it('answers 403 for a valid token that carries no tenant', async () => {
      const token = await t.issuer.issue(tenantA, {
        claims: { tenant_id: undefined },
      });

      await t.as(token).get('/projects').expect(403);
    });

    it('ignores a token passed in the query string', async () => {
      const token = await t.issuer.issue(tenantA);

      await t.anonymous().get(`/projects?access_token=${token}`).expect(401);
    });
  });

  describe('projects', () => {
    it('creates and lists projects within the caller’s tenant only', async () => {
      const created = await createProject(alice, 'Website relaunch');

      expect(created).toEqual({
        id: expect.any(String),
        name: 'Website relaunch',
        createdAt: expect.any(String),
      });
      expect((await alice.get('/projects').expect(200)).body).toContainEqual(
        created,
      );
      expect((await bob.get('/projects').expect(200)).body).not.toContainEqual(
        created,
      );
    });

    it('answers 404, not 403, for another tenant’s project', async () => {
      const project = await createProject(alice, 'Private to A');

      await bob.get(`/projects/${project.id}`).expect(404);
    });

    it('refuses a tenantId in the body instead of ignoring it', async () => {
      const response = await alice
        .post('/projects', { name: 'Smuggled', tenantId: tenantB })
        .expect(400);

      expect(JSON.stringify(response.body.issues)).toContain('tenantId');
    });

    it('answers 409 for a duplicate name in the same tenant', async () => {
      await createProject(alice, 'Twice');

      await alice.post('/projects', { name: 'Twice' }).expect(409);
    });

    it('answers 400 for an id that is not a UUID', async () => {
      await alice.get('/projects/not-a-uuid').expect(400);
    });
  });

  describe('tasks', () => {
    it('adds, filters and updates tasks', async () => {
      const project = await createProject(alice, 'Task flow');

      const { body: task } = await alice
        .post(`/projects/${project.id}/tasks`, {
          title: 'Write the README',
          dueDate: '2027-01-15',
        })
        .expect(201);
      expect(task).toMatchObject({ status: 'todo', dueDate: '2027-01-15' });

      await alice.patch(`/tasks/${task.id}`, { status: 'done' }).expect(200);

      const { body: done } = await alice
        .get(`/projects/${project.id}/tasks?status=done`)
        .expect(200);
      expect(done).toEqual([
        expect.objectContaining({ id: task.id, status: 'done' }),
      ]);
    });

    it('does not let another tenant read or change a task', async () => {
      const project = await createProject(alice, 'Hands off');
      const { body: task } = await alice
        .post(`/projects/${project.id}/tasks`, { title: 'Alice only' })
        .expect(201);

      await bob.get(`/projects/${project.id}/tasks`).expect(404);
      await bob.patch(`/tasks/${task.id}`, { status: 'done' }).expect(404);
    });

    it('rejects an unknown status', async () => {
      const project = await createProject(alice, 'Statuses');

      await alice
        .get(`/projects/${project.id}/tasks?status=archived`)
        .expect(400);
    });
  });
});
