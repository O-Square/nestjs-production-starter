import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import type pg from 'pg';
import { Public } from '../auth/decorators.js';
import { InjectPool } from '../db/database.module.js';

const READINESS_TIMEOUT_MS = 2_000;

@Public()
@Controller('health')
export class HealthController {
  constructor(@InjectPool() private readonly pool: pg.Pool) {}

  /**
   * Liveness: "is the process up and serving HTTP?" It deliberately checks no
   * dependencies. If it did, a database blip would make the orchestrator
   * restart every healthy API container at once.
   */
  @Get()
  live() {
    return { status: 'ok' };
  }

  /**
   * Readiness: "should this instance receive traffic right now?" A failing
   * check takes the instance out of the load balancer without restarting it.
   * The response says which dependency is down, never why: error details
   * stay in the logs.
   */
  @Get('ready')
  async ready() {
    try {
      await withTimeout(this.pool.query('select 1'), READINESS_TIMEOUT_MS);
      return { status: 'ok', checks: { database: 'up' } };
    } catch {
      throw new ServiceUnavailableException({
        status: 'error',
        checks: { database: 'down' },
      });
    }
  }
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    promise,
    new Promise<never>((_, reject) =>
      setTimeout(
        () => reject(new Error(`timed out after ${ms}ms`)),
        ms,
      ).unref(),
    ),
  ]);
}
