import type { INestApplication } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/app.setup.js';
import { startTestDatabase, type TestDatabase } from './database.js';
import { testEnv } from './env.js';
import { TestIssuer } from './oidc-issuer.js';

export interface TestApp {
  app: INestApplication;
  db: TestDatabase;
  issuer: TestIssuer;
  /** Where the app listens, for clients other than supertest (MCP). */
  baseUrl: string;
  /** An HTTP client with no credentials. */
  anonymous: () => ReturnType<typeof request>;
  /** An HTTP client that sends `token` as a bearer token. */
  as: (token: string) => ApiClient;
  close(): Promise<void>;
}

export interface ApiClient {
  get(path: string): request.Test;
  post(path: string, body?: object): request.Test;
  patch(path: string, body?: object): request.Test;
}

/**
 * The whole application, as `main.ts` builds it, wired to a fresh database
 * and to the in-process token issuer. Only the identity provider is replaced;
 * Postgres, row-level security and the HTTP stack are real.
 */
export async function startTestApp(
  overrides: Record<string, string> = {},
): Promise<TestApp> {
  const [db, issuer] = await Promise.all([
    startTestDatabase(),
    TestIssuer.start(),
  ]);
  const moduleRef = await Test.createTestingModule({
    imports: [
      AppModule.forRoot(
        testEnv({
          DATABASE_URL: db.appUrl,
          OIDC_ISSUER: issuer.issuer,
          ...overrides,
        }),
      ),
    ],
  }).compile();
  const app = configureApp(
    moduleRef.createNestApplication<NestExpressApplication>({ logger: false }),
  );
  await app.listen(0, '127.0.0.1');
  const server = app.getHttpServer();
  const { port } = server.address() as { port: number };

  return {
    app,
    db,
    issuer,
    baseUrl: `http://127.0.0.1:${port}`,
    anonymous: () => request(server),
    as: (token) => ({
      get: (path) => request(server).get(path).auth(token, { type: 'bearer' }),
      post: (path, body) =>
        request(server).post(path).auth(token, { type: 'bearer' }).send(body),
      patch: (path, body) =>
        request(server).patch(path).auth(token, { type: 'bearer' }).send(body),
    }),
    async close() {
      await app.close();
      await Promise.all([db.stop(), issuer.close()]);
    },
  };
}
