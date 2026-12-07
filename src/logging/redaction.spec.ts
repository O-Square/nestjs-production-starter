import { describe, expect, it } from 'vitest';
import { incomingRequestId, redactUrl } from './redaction.js';

describe('redactUrl', () => {
  it('masks tokens and secrets in the query string, keeping everything else', () => {
    expect(
      redactUrl('/projects?status=todo&access_token=eyJhbGci.x.y&code=abc'),
    ).toBe('/projects?status=todo&access_token=[redacted]&code=[redacted]');
  });

  it('matches parameter names case-insensitively', () => {
    expect(redactUrl('/cb?Access_Token=x')).toBe('/cb?Access_Token=[redacted]');
  });

  it('leaves URLs without secrets alone', () => {
    expect(redactUrl('/projects/1/tasks?status=done')).toBe(
      '/projects/1/tasks?status=done',
    );
    expect(redactUrl(undefined)).toBeUndefined();
  });
});

describe('incomingRequestId', () => {
  it('reuses a short, plain id from the caller', () => {
    expect(incomingRequestId('req-42')).toBe('req-42');
    expect(incomingRequestId('6f1c2b1e-9d1e-4c4b-8a5f-1f8e2d3c4b5a')).toBe(
      '6f1c2b1e-9d1e-4c4b-8a5f-1f8e2d3c4b5a',
    );
  });

  it.each([
    ['empty', ''],
    ['too long', 'x'.repeat(129)],
    ['spaces', 'id with spaces'],
    ['a forged log line', 'ok\n{"level":30,"msg":"admin logged in"}'],
    ['not a string', ['a', 'b']],
  ])('ignores %s', (_label, value) => {
    expect(incomingRequestId(value)).toBeUndefined();
  });
});
