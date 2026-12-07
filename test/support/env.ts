import { parseEnv, type Env } from '../../src/config/env.js';

/** A valid config for tests; override what the test cares about. */
export function testEnv(overrides: Record<string, string>): Env {
  return parseEnv({ NODE_ENV: 'test', LOG_LEVEL: 'silent', ...overrides });
}
