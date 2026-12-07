import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { startTestDatabase, type TestDatabase } from './support/database.js';
import { testEnv } from './support/env.js';
import { TestIssuer } from './support/oidc-issuer.js';

const tenantA = randomUUID();
const tenantB = randomUUID();

describe('HTTP API with token auth', () => {
  let db: TestDatabase;
  let issuer: TestIssuer;
  let app: INestApplication;
  let alice: string;
  let bob: string;

  beforeAll(async () => {
    [db, issuer] = await Promise.all([startTestDatabase(), TestIssuer.start()]);
    const moduleRef = await Test.createTestingModule({
      imports: [
        AppModule.forRoot(
          testEnv({ DATABASE_URL: db.appUrl, OIDC_ISSUER: issuer.issuer }),
        ),
      ],
    }).compile();
    app = await moduleRef.createNestApplication({ logger: false }).init();
    alice = await issuer.issue(tenantA);
    bob = await issuer.issue(tenantB);
  });

  afterAll(async () => {
    await app?.close();
    await Promise.all([db?.stop(), issuer?.close()]);
  });

  const api = () => request(app.getHttpServer());

  describe('authentication', () => {
    it('keeps the health endpoints public', async () => {
      await api().get('/health').expect(200);
      await api().get('/health/ready').expect(200);
    });

    it('answers 401 with a Bearer challenge when there is no token', async () => {
      const response = await api().get('/projects').expect(401);

      expect(response.headers['www-authenticate']).toBe(
        'Bearer realm="nestjs-production-starter"',
      );
    });

    it('answers 401 for a validly signed token minted for another API', async () => {
      const token = await issuer.issue(tenantA, {
        claims: { aud: 'billing-api' },
      });

      const response = await api()
        .get('/projects')
        .auth(token, { type: 'bearer' })
        .expect(401);

      expect(response.headers['www-authenticate']).toContain(
        'error="invalid_token"',
      );
      // Why it failed stays in our logs.
      expect(JSON.stringify(response.body)).not.toMatch(/aud|audience/i);
    });

    it('answers 403 for a valid token that carries no tenant', async () => {
      const token = await issuer.issue(tenantA, {
        claims: { tenant_id: undefined },
      });

      await api().get('/projects').auth(token, { type: 'bearer' }).expect(403);
    });

    it('ignores a token passed in the query string', async () => {
      await api().get(`/projects?access_token=${alice}`).expect(401);
    });
  });

  describe('projects', () => {
    it('creates and lists projects within the caller’s tenant only', async () => {
      const created = await api()
        .post('/projects')
        .auth(alice, { type: 'bearer' })
        .send({ name: 'Website relaunch' })
        .expect(201);

      expect(created.body).toEqual({
        id: expect.any(String),
        name: 'Website relaunch',
        createdAt: expect.any(String),
      });

      const aliceList = await api()
        .get('/projects')
        .auth(alice, { type: 'bearer' })
        .expect(200);
      const bobList = await api()
        .get('/projects')
        .auth(bob, { type: 'bearer' })
        .expect(200);

      expect(aliceList.body).toContainEqual(created.body);
      expect(bobList.body).not.toContainEqual(created.body);
    });

    it('answers 404, not 403, for another tenant’s project', async () => {
      const { body: project } = await api()
        .post('/projects')
        .auth(alice, { type: 'bearer' })
        .send({ name: 'Private to A' })
        .expect(201);

      await api()
        .get(`/projects/${project.id}`)
        .auth(bob, { type: 'bearer' })
        .expect(404);
    });

    it('refuses a tenantId in the body instead of ignoring it', async () => {
      const response = await api()
        .post('/projects')
        .auth(alice, { type: 'bearer' })
        .send({ name: 'Smuggled', tenantId: tenantB })
        .expect(400);

      expect(JSON.stringify(response.body.issues)).toContain('tenantId');
    });

    it('answers 409 for a duplicate name in the same tenant', async () => {
      const body = { name: 'Twice' };
      await api()
        .post('/projects')
        .auth(alice, { type: 'bearer' })
        .send(body)
        .expect(201);
      await api()
        .post('/projects')
        .auth(alice, { type: 'bearer' })
        .send(body)
        .expect(409);
    });

    it('answers 400 for an id that is not a UUID', async () => {
      await api()
        .get('/projects/not-a-uuid')
        .auth(alice, { type: 'bearer' })
        .expect(400);
    });
  });

  describe('tasks', () => {
    it('adds, filters and updates tasks', async () => {
      const { body: project } = await api()
        .post('/projects')
        .auth(alice, { type: 'bearer' })
        .send({ name: 'Task flow' })
        .expect(201);

      const { body: task } = await api()
        .post(`/projects/${project.id}/tasks`)
        .auth(alice, { type: 'bearer' })
        .send({ title: 'Write the README', dueDate: '2027-01-15' })
        .expect(201);
      expect(task).toMatchObject({ status: 'todo', dueDate: '2027-01-15' });

      await api()
        .patch(`/tasks/${task.id}`)
        .auth(alice, { type: 'bearer' })
        .send({ status: 'done' })
        .expect(200);

      const { body: done } = await api()
        .get(`/projects/${project.id}/tasks?status=done`)
        .auth(alice, { type: 'bearer' })
        .expect(200);
      expect(done).toEqual([
        expect.objectContaining({ id: task.id, status: 'done' }),
      ]);
    });

    it('does not let another tenant read or change a task', async () => {
      const { body: project } = await api()
        .post('/projects')
        .auth(alice, { type: 'bearer' })
        .send({ name: 'Hands off' })
        .expect(201);
      const { body: task } = await api()
        .post(`/projects/${project.id}/tasks`)
        .auth(alice, { type: 'bearer' })
        .send({ title: 'Alice only' })
        .expect(201);

      await api()
        .get(`/projects/${project.id}/tasks`)
        .auth(bob, { type: 'bearer' })
        .expect(404);
      await api()
        .patch(`/tasks/${task.id}`)
        .auth(bob, { type: 'bearer' })
        .send({ status: 'done' })
        .expect(404);
    });

    it('rejects an unknown status', async () => {
      const { body: project } = await api()
        .post('/projects')
        .auth(alice, { type: 'bearer' })
        .send({ name: 'Statuses' })
        .expect(201);

      await api()
        .get(`/projects/${project.id}/tasks?status=archived`)
        .auth(alice, { type: 'bearer' })
        .expect(400);
    });
  });
});
