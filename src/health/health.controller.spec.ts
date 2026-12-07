import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterEach, describe, it, vi } from 'vitest';
import { PG_POOL } from '../db/database.module.js';
import { HealthController } from './health.controller.js';

describe('HealthController', () => {
  let app: INestApplication;

  async function startWithPool(query: () => Promise<unknown>) {
    const moduleRef = await Test.createTestingModule({
      controllers: [HealthController],
      providers: [{ provide: PG_POOL, useValue: { query: vi.fn(query) } }],
    }).compile();
    app = await moduleRef.createNestApplication().init();
  }

  afterEach(() => app.close());

  it('GET /health answers 200 even when the database is down', async () => {
    await startWithPool(() => Promise.reject(new Error('connection refused')));

    await request(app.getHttpServer())
      .get('/health')
      .expect(200)
      .expect({ status: 'ok' });
  });

  it('GET /health/ready answers 200 when the database responds', async () => {
    await startWithPool(() => Promise.resolve({ rows: [] }));

    await request(app.getHttpServer())
      .get('/health/ready')
      .expect(200)
      .expect({ status: 'ok', checks: { database: 'up' } });
  });

  it('GET /health/ready answers 503 without leaking the error', async () => {
    await startWithPool(() =>
      Promise.reject(new Error('password authentication failed for user x')),
    );

    await request(app.getHttpServer())
      .get('/health/ready')
      .expect(503)
      .expect({ status: 'error', checks: { database: 'down' } });
  });
});
