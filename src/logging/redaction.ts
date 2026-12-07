/**
 * What never reaches the logs. Pino replaces these paths with "[redacted]"
 * in every log line, including the automatic request logs.
 */
export const REDACTED_PATHS = [
  // Credentials in headers.
  'req.headers.authorization',
  'req.headers["proxy-authorization"]',
  'req.headers.cookie',
  'req.headers["x-api-key"]',
  'res.headers["set-cookie"]',
  // Secrets in anything we log ourselves, one or two levels deep.
  ...[
    'password',
    'token',
    'accessToken',
    'access_token',
    'refreshToken',
    'refresh_token',
    'idToken',
    'id_token',
    'clientSecret',
    'client_secret',
    'secret',
  ].flatMap((key) => [key, `*.${key}`, `*.*.${key}`]),
];

const SENSITIVE_QUERY_PARAMS =
  /([?&](?:access_token|refresh_token|id_token|token|code|client_secret|password)=)[^&#]*/gi;

/**
 * Masks secrets in a URL's query string. The API never accepts a token in
 * the query string, but a client can still send one, and the access log
 * records the URL before anything rejects it.
 */
export function redactUrl(url: string | undefined): string | undefined {
  return url?.replace(SENSITIVE_QUERY_PARAMS, '$1[redacted]');
}

const SAFE_REQUEST_ID = /^[\w.:-]{1,128}$/;

/**
 * Reuses the caller's X-Request-Id when it is a short, plain identifier, so
 * one id follows a request across services. Anything else (too long, spaces,
 * newlines that could forge extra log lines) is ignored.
 */
export function incomingRequestId(header: unknown): string | undefined {
  return typeof header === 'string' && SAFE_REQUEST_ID.test(header)
    ? header
    : undefined;
}
