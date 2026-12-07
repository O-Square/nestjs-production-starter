import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type ApiClient, startTestApp, type TestApp } from './support/app.js';
import { withClient } from './support/database.js';

const acme = randomUUID();
const globex = randomUUID();

interface Project {
  id: string;
  name: string;
}
interface Task {
  id: string;
  title: string;
  status: string;
  dueDate: string | null;
}

/**
 * One story, start to finish, the way two real customers would use the API
 * on the same day. Each step depends on the one before, so this reads top to
 * bottom like a script; the focused cases live in http-api.int-spec.ts.
 *
 * Everything is real except the identity provider: HTTP, validation, the
 * services, Postgres with row-level security, and the API's own database role.
 */
describe('a day in the life of two tenants', () => {
  let t: TestApp;
  let alice: ApiClient; // works at Acme
  let bob: ApiClient; // works at Globex

  let acmeWebsite: Project;
  let globexWebsite: Project;
  const acmeTasks: Task[] = [];

  beforeAll(async () => {
    t = await startTestApp();
    alice = t.as(await t.issuer.issue(acme));
    bob = t.as(await t.issuer.issue(globex));
  });

  afterAll(() => t?.close());

  it('1. both start with an empty workspace', async () => {
    await alice.get('/projects').expect(200, []);
    await bob.get('/projects').expect(200, []);
  });

  it('2. both create a project with the same name, which is allowed across tenants', async () => {
    acmeWebsite = (
      await alice.post('/projects', { name: 'Website' }).expect(201)
    ).body;
    globexWebsite = (
      await bob.post('/projects', { name: 'Website' }).expect(201)
    ).body;

    expect(acmeWebsite.id).not.toBe(globexWebsite.id);
  });

  it('3. Alice plans the work', async () => {
    for (const [title, dueDate] of [
      ['Design the landing page', '2027-01-10'],
      ['Write the copy', '2027-01-12'],
      ['Set up analytics', undefined],
    ] as const) {
      const { body } = await alice
        .post(`/projects/${acmeWebsite.id}/tasks`, { title, dueDate })
        .expect(201);
      acmeTasks.push(body);
    }

    const { body } = await alice
      .get(`/projects/${acmeWebsite.id}/tasks`)
      .expect(200);
    expect(body.map((task: Task) => task.title)).toEqual([
      'Design the landing page',
      'Write the copy',
      'Set up analytics',
    ]);
  });

  it('4. Alice moves work along, and the status filter follows', async () => {
    const [design, copy] = acmeTasks;
    await alice.patch(`/tasks/${design!.id}`, { status: 'done' }).expect(200);
    await alice
      .patch(`/tasks/${copy!.id}`, { status: 'in_progress' })
      .expect(200);

    const byStatus = async (status: string) =>
      (
        await alice
          .get(`/projects/${acmeWebsite.id}/tasks?status=${status}`)
          .expect(200)
      ).body.map((task: Task) => task.title);

    expect(await byStatus('done')).toEqual(['Design the landing page']);
    expect(await byStatus('in_progress')).toEqual(['Write the copy']);
    expect(await byStatus('todo')).toEqual(['Set up analytics']);
  });

  it('5. Bob sees only Globex, and every way into Acme’s data is a 404', async () => {
    const { body: bobsProjects } = await bob.get('/projects').expect(200);
    expect(bobsProjects).toEqual([
      expect.objectContaining({ id: globexWebsite.id }),
    ]);

    const acmeTask = acmeTasks[2]!;
    await bob.get(`/projects/${acmeWebsite.id}`).expect(404);
    await bob.get(`/projects/${acmeWebsite.id}/tasks`).expect(404);
    await bob
      .post(`/projects/${acmeWebsite.id}/tasks`, { title: 'Planted by Bob' })
      .expect(404);
    await bob.patch(`/tasks/${acmeTask.id}`, { status: 'done' }).expect(404);
  });

  it('6. when Alice’s token expires she is turned away, and a fresh one works', async () => {
    const expired = await t.issuer.issue(acme, { expiresIn: '-1m' });
    await t.as(expired).get('/projects').expect(401);

    const fresh = t.as(await t.issuer.issue(acme));
    await fresh.get(`/projects/${acmeWebsite.id}`).expect(200);
  });

  it('7. underneath the API, every row belongs to the tenant that wrote it', async () => {
    // As the owner, which sees past row-level security: the ground truth.
    const rows = await withClient(t.db.ownerUrl, async (c) => {
      const { rows } = await c.query<{
        tenant_id: string;
        projects: number;
        tasks: number;
        done: number;
      }>(`
        select p.tenant_id,
               count(distinct p.id)::int as projects,
               count(t.id)::int as tasks,
               count(t.id) filter (where t.status = 'done')::int as done
        from projects p
        left join tasks t on t.project_id = p.id and t.tenant_id = p.tenant_id
        group by p.tenant_id
        order by projects desc, tasks desc`);
      return rows;
    });

    expect(rows).toEqual(
      expect.arrayContaining([
        { tenant_id: acme, projects: 1, tasks: 3, done: 1 },
        { tenant_id: globex, projects: 1, tasks: 0, done: 0 },
      ]),
    );
    expect(rows).toHaveLength(2);
  });
});
