import { Controller, Get } from '@nestjs/common';

/**
 * Liveness: "is the process up and serving HTTP?" It deliberately checks no
 * dependencies. If it did, a database blip would make the orchestrator restart
 * every healthy API container at once. Readiness, which does check
 * dependencies, arrives with the database in step 2.
 */
@Controller('health')
export class HealthController {
  @Get()
  live() {
    return { status: 'ok' };
  }
}
