import { describe, expect, it } from 'vitest';
import { bearerChallenge, bearerToken } from './bearer.js';

describe('bearerToken', () => {
  it('reads the token from a Bearer header, whatever the scheme’s case', () => {
    expect(bearerToken('Bearer abc.def.ghi')).toBe('abc.def.ghi');
    expect(bearerToken('bearer abc.def.ghi')).toBe('abc.def.ghi');
  });

  it.each([undefined, '', 'Basic dXNlcjpwYXNz', 'Bearer', 'Bearer a b'])(
    'returns nothing for %j',
    (header) => {
      expect(bearerToken(header)).toBeUndefined();
    },
  );
});

describe('bearerChallenge', () => {
  it('builds a WWW-Authenticate value with the realm first', () => {
    expect(bearerChallenge({ error: 'invalid_token' })).toBe(
      'Bearer realm="nestjs-production-starter", error="invalid_token"',
    );
  });
});
