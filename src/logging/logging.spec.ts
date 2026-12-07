import { Writable } from 'node:stream';
import {
  type CanActivate,
  Controller,
  Get,
  type INestApplication,
  Injectable,
  UseGuards,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { LoggerModule, PinoLogger } from 'nestjs-pino';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { AuthenticatedRequest } from '../auth/decorators.js';
import { parseEnv } from '../config/env.js';
import { toTenantId } from '../tenancy/tenant-id.js';
import { loggerParams } from './logging.js';

const tenantId = toTenantId('11111111-1111-4111-8111-111111111111');

@Injectable()
class FakeAuthGuard implements CanActivate {
  canActivate(context: Parameters<CanActivate['canActivate']>[0]) {
    const req = context.switchToHttp().getRequest<AuthenticatedRequest>();
    req.principal = {
      subject: 'user-1',
      tenantId,
      clientId: 'cli',
      scopes: [],
      expiresAt: 0,
      token: 'the-raw-token',
    };
    return true;
  }
}

@Controller()
class ProbeController {
  constructor(private readonly logger: PinoLogger) {}

  @Get('open')
  open() {
    return { ok: true };
  }

  @Get('signed-in')
  @UseGuards(FakeAuthGuard)
  signedIn() {
    return { ok: true };
  }

  @Get('careless')
  careless() {
    // Application code logging something it shouldn't.
    this.logger.info(
      { password: 'hunter2', user: { token: 'abc', name: 'Ada' } },
      'careless log',
    );
    return { ok: true };
  }

  @Get('health')
  health() {
    return { status: 'ok' };
  }
}

describe('request logging', () => {
  let app: INestApplication;
  const lines: string[] = [];
  const logs = () => lines.map((line) => JSON.parse(line));

  beforeAll(async () => {
    const destination = new Writable({
      write(chunk, _encoding, done) {
        lines.push(...chunk.toString().trim().split('\n'));
        done();
      },
    });
    const env = parseEnv({
      NODE_ENV: 'test',
      LOG_LEVEL: 'info',
      DATABASE_URL: 'postgres://unused@localhost/unused',
      OIDC_ISSUER: 'https://login.example.com/realms/test',
      OIDC_AUDIENCE: 'projects-api',
    });
    const moduleRef = await Test.createTestingModule({
      imports: [LoggerModule.forRoot(loggerParams(env, destination))],
      controllers: [ProbeController],
    }).compile();
    app = await moduleRef.createNestApplication({ logger: false }).init();
  });

  beforeEach(() => {
    lines.length = 0;
  });

  afterAll(() => app.close());

  const requestLog = () => logs().find((entry) => entry.req && entry.res);

  it('writes one JSON line per request with method, url, status and duration', async () => {
    await request(app.getHttpServer()).get('/open').expect(200);

    expect(requestLog()).toMatchObject({
      level: 30,
      req: { method: 'GET', url: '/open' },
      res: { statusCode: 200 },
      responseTime: expect.any(Number),
    });
  });

  it('redacts credentials in headers and in the query string', async () => {
    await request(app.getHttpServer())
      .get('/open?access_token=leaked-token&status=todo')
      .set('Authorization', 'Bearer header-token')
      .set('Cookie', 'session=cookie-secret');

    const output = lines.join('\n');
    expect(output).not.toMatch(/leaked-token|header-token|cookie-secret/);
    expect(requestLog().req).toMatchObject({
      url: '/open?access_token=[redacted]&status=todo',
      headers: { authorization: '[redacted]', cookie: '[redacted]' },
    });
  });

  it('redacts secrets in objects the application logs', async () => {
    await request(app.getHttpServer()).get('/careless').expect(200);

    const entry = logs().find((line) => line.msg === 'careless log');
    expect(entry).toMatchObject({
      password: '[redacted]',
      user: { token: '[redacted]', name: 'Ada' },
    });
  });

  it('reuses a safe X-Request-Id, echoes it, and stamps it on the log line', async () => {
    const response = await request(app.getHttpServer())
      .get('/open')
      .set('X-Request-Id', 'req-42');

    expect(response.headers['x-request-id']).toBe('req-42');
    expect(requestLog().req.id).toBe('req-42');
  });

  it('generates a request id when the caller sends none, or an unsafe one', async () => {
    const response = await request(app.getHttpServer())
      .get('/open')
      .set('X-Request-Id', 'x'.repeat(500));

    expect(response.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('records which tenant and user made an authenticated request, never the token', async () => {
    await request(app.getHttpServer()).get('/signed-in').expect(200);

    expect(requestLog()).toMatchObject({
      tenant_id: tenantId,
      user_id: 'user-1',
    });
    expect(lines.join('\n')).not.toContain('the-raw-token');
  });

  it('does not log health probes', async () => {
    await request(app.getHttpServer()).get('/health').expect(200);

    expect(requestLog()).toBeUndefined();
  });
});
