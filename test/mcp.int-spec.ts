import { randomUUID } from 'node:crypto';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startTestApp, type TestApp } from './support/app.js';

const acme = randomUUID();
const globex = randomUUID();

/**
 * The MCP endpoint driven by the SDK's own client, the way Claude or any
 * other MCP client talks to it: real HTTP, real tokens from the test issuer,
 * real Postgres with row-level security.
 */
describe('MCP endpoint', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await startTestApp({
      MCP_ENABLED: 'true',
      PUBLIC_URL: 'https://api.example.com',
      MCP_ALLOWED_ORIGINS: 'http://localhost:6274',
    });
  });

  afterAll(() => t?.close());

  async function connect(tenantId: string): Promise<Client> {
    const token = await t.issuer.issue(tenantId);
    const client = new Client({ name: 'test-client', version: '1.0.0' });
    await client.connect(
      new StreamableHTTPClientTransport(new URL(`${t.baseUrl}/mcp`), {
        requestInit: { headers: { Authorization: `Bearer ${token}` } },
      }),
    );
    return client;
  }

  async function call(
    client: Client,
    name: string,
    args: Record<string, unknown> = {},
  ) {
    const result = (await client.callTool({
      name,
      arguments: args,
    })) as CallToolResult;
    const text = result.content
      .map((part) => (part.type === 'text' ? part.text : ''))
      .join('\n');
    return { text, isError: result.isError ?? false };
  }

  describe('discovery and auth', () => {
    it('answers 401 with a pointer to its protected resource metadata', async () => {
      const response = await t.anonymous().post('/mcp').send({}).expect(401);

      expect(response.headers['www-authenticate']).toContain(
        'resource_metadata="https://api.example.com/.well-known/oauth-protected-resource/mcp"',
      );
    });

    it('serves metadata that names the identity provider as the authorization server', async () => {
      const { body } = await t
        .anonymous()
        .get('/.well-known/oauth-protected-resource/mcp')
        .expect(200);

      expect(body).toMatchObject({
        resource: 'https://api.example.com/mcp',
        authorization_servers: [t.issuer.issuer],
        bearer_methods_supported: ['header'],
      });
    });

    it('refuses browser requests from origins that are not allowed', async () => {
      const token = await t.issuer.issue(acme);

      await t
        .anonymous()
        .post('/mcp')
        .set('Authorization', `Bearer ${token}`)
        .set('Origin', 'https://evil.example')
        .send({})
        .expect(403);
    });

    it('answers 405 to GET, since the server is stateless', async () => {
      const token = await t.issuer.issue(acme);

      await t.as(token).get('/mcp').expect(405);
    });
  });

  describe('tools', () => {
    it('lists the three tools, none of which accepts a tenant', async () => {
      const client = await connect(acme);
      const { tools } = await client.listTools();

      expect(tools.map((tool) => tool.name).sort()).toEqual([
        'create_task',
        'find_tasks',
        'update_task_status',
      ]);
      for (const tool of tools) {
        expect(tool.description?.length).toBeGreaterThan(50);
        expect(JSON.stringify(tool.inputSchema)).not.toMatch(/tenant/i);
      }
      expect(
        tools.find((tool) => tool.name === 'find_tasks')?.annotations,
      ).toMatchObject({ readOnlyHint: true });
      await client.close();
    });

    it('plans, starts and finishes work through the tools', async () => {
      const { body: project } = await t
        .as(await t.issuer.issue(acme))
        .post('/projects', { name: 'Launch' })
        .expect(201);
      const client = await connect(acme);

      const created = await call(client, 'create_task', {
        project_id: project.id,
        title: 'Write the announcement',
        due_date: '2027-02-01',
      });
      expect(created.isError).toBe(false);
      expect(created.text).toContain(
        'Added "Write the announcement" to Launch',
      );
      const taskId = /task ([0-9a-f-]{36})/.exec(created.text)?.[1];

      const open = await call(client, 'find_tasks');
      expect(open.text).toContain('Launch (project');
      expect(open.text).toContain(
        'Write the announcement: todo, due 2027-02-01',
      );

      const done = await call(client, 'update_task_status', {
        task_id: taskId,
        status: 'done',
      });
      expect(done.text).toBe('"Write the announcement" is now done.');

      const stillOpen = await call(client, 'find_tasks');
      expect(stillOpen.text).not.toContain('Write the announcement');
      expect(stillOpen.text).toContain('- no open tasks');
      await client.close();
    });

    it('keeps tenants apart: another tenant’s ids are simply not found', async () => {
      const { body: project } = await t
        .as(await t.issuer.issue(acme))
        .post('/projects', { name: 'Acme secret plan' })
        .expect(201);
      const bob = await connect(globex);

      const overview = await call(bob, 'find_tasks', { status: 'all' });
      expect(overview.text).toBe('No projects yet.');

      const planted = await call(bob, 'create_task', {
        project_id: project.id,
        title: 'Planted by Globex',
      });
      expect(planted).toEqual({ isError: true, text: 'Project not found' });
      await bob.close();
    });

    it('rejects invalid input before it reaches a service', async () => {
      const client = await connect(acme);

      const result = await call(client, 'update_task_status', {
        task_id: 'not-a-uuid',
        status: 'archived',
      });

      expect(result.isError).toBe(true);
      await client.close();
    });
  });
});

describe('MCP switched off (the default)', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await startTestApp();
  });

  afterAll(() => t?.close());

  it('has no /mcp route and no metadata', async () => {
    const token = await t.issuer.issue(acme);

    await t.as(token).post('/mcp', {}).expect(404);
    await t
      .anonymous()
      .get('/.well-known/oauth-protected-resource')
      .expect(404);
  });
});
