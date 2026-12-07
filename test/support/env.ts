import { parseEnv, type Env } from '../../src/config/env.js';
import { TEST_AUDIENCE } from './oidc-issuer.js';

/** A valid config for tests; override what the test cares about. */
export function testEnv(overrides: Record<string, string>): Env {
  return parseEnv({
    NODE_ENV: 'test',
    LOG_LEVEL: 'silent',
    // Overridden by tests that verify tokens (they start a TestIssuer).
    OIDC_ISSUER: 'http://127.0.0.1:1/realms/unused',
    OIDC_AUDIENCE: TEST_AUDIENCE,
    ...overrides,
  });
}
