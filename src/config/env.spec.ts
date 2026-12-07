import { describe, expect, it } from 'vitest';
import { parseEnv } from './env.js';

const valid = {
  DATABASE_URL: 'postgres://app:s3cret-password@localhost:5432/app',
  OIDC_ISSUER: 'https://login.example.com/realms/acme',
  OIDC_AUDIENCE: 'projects-api',
};

describe('parseEnv', () => {
  it('applies defaults for optional variables', () => {
    const env = parseEnv(valid);

    expect(env.NODE_ENV).toBe('development');
    expect(env.PORT).toBe(3000);
    expect(env.LOG_LEVEL).toBe('info');
  });

  it('coerces PORT from a string, because environment variables are always strings', () => {
    expect(parseEnv({ ...valid, PORT: '8080' }).PORT).toBe(8080);
  });

  it('fails when a required variable is missing', () => {
    expect(() => parseEnv({})).toThrow(/DATABASE_URL: is required/);
  });

  it('rejects a DATABASE_URL that is not a Postgres URL', () => {
    expect(() =>
      parseEnv({ DATABASE_URL: 'mysql://app@localhost/app' }),
    ).toThrow(/DATABASE_URL/);
  });

  it('rejects an out-of-range PORT', () => {
    expect(() => parseEnv({ ...valid, PORT: '70000' })).toThrow(/PORT/);
  });

  it('defaults to RS256 and the tenant_id claim', () => {
    const env = parseEnv(valid);

    expect(env.OIDC_ALGORITHMS).toEqual(['RS256']);
    expect(env.OIDC_TENANT_CLAIM).toBe('tenant_id');
  });

  it('accepts a list of asymmetric algorithms', () => {
    expect(
      parseEnv({ ...valid, OIDC_ALGORITHMS: 'RS256, ES256' }).OIDC_ALGORITHMS,
    ).toEqual(['RS256', 'ES256']);
  });

  it.each(['none', 'HS256', 'RS256,HS512'])(
    'refuses %s as a token algorithm',
    (algorithms) => {
      expect(() => parseEnv({ ...valid, OIDC_ALGORITHMS: algorithms })).toThrow(
        /OIDC_ALGORITHMS/,
      );
    },
  );

  it('keeps MCP off unless switched on, and parses "false" as false', () => {
    expect(parseEnv(valid).MCP_ENABLED).toBe(false);
    expect(parseEnv({ ...valid, MCP_ENABLED: 'true' }).MCP_ENABLED).toBe(true);
    expect(parseEnv({ ...valid, MCP_ENABLED: 'false' }).MCP_ENABLED).toBe(
      false,
    );
  });

  it('normalises PUBLIC_URL and splits MCP_ALLOWED_ORIGINS', () => {
    const env = parseEnv({
      ...valid,
      PUBLIC_URL: 'https://api.example.com/',
      MCP_ALLOWED_ORIGINS: 'http://localhost:6274, https://app.example.com',
    });

    expect(env.PUBLIC_URL).toBe('https://api.example.com');
    expect(env.MCP_ALLOWED_ORIGINS).toEqual([
      'http://localhost:6274',
      'https://app.example.com',
    ]);
  });

  it('lists every problem at once, so you fix them in one go', () => {
    const run = () => parseEnv({ PORT: 'abc', LOG_LEVEL: 'loud' });

    expect(run).toThrow(/DATABASE_URL/);
    expect(run).toThrow(/PORT/);
    expect(run).toThrow(/LOG_LEVEL/);
  });

  it('never echoes values back, so secrets do not end up in crash logs', () => {
    const secret = 'super-secret-value';

    expect(() => parseEnv({ DATABASE_URL: secret })).toThrow(
      expect.objectContaining({
        message: expect.not.stringContaining(secret),
      }),
    );
  });
});
