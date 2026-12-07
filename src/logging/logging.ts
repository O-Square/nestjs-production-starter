import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Params } from 'nestjs-pino';
import type { DestinationStream } from 'pino';
import type { AuthenticatedRequest } from '../auth/decorators.js';
import type { Env } from '../config/env.js';
import { incomingRequestId, REDACTED_PATHS, redactUrl } from './redaction.js';

export const REQUEST_ID_HEADER = 'x-request-id';

/**
 * Structured JSON logs with pino: one line per request with its id, status
 * and duration, plus the tenant and user when the request was authenticated.
 * Pass a destination to capture the output (tests do).
 */
export function loggerParams(
  env: Env,
  destination?: DestinationStream,
): Params {
  const options: NonNullable<Exclude<Params['pinoHttp'], unknown[]>> = {
    level: env.LOG_LEVEL,
    redact: { paths: REDACTED_PATHS, censor: '[redacted]' },

    // The correlation id: reused from the caller when safe, otherwise new,
    // and always echoed back so a client can quote it in a bug report.
    genReqId: (req: IncomingMessage, res: ServerResponse) => {
      const id =
        incomingRequestId(req.headers[REQUEST_ID_HEADER]) ?? randomUUID();
      res.setHeader(REQUEST_ID_HEADER, id);
      return id;
    },

    serializers: {
      req: (req: {
        id: string;
        method: string;
        url: string;
        headers: object;
      }) => ({
        id: req.id,
        method: req.method,
        url: redactUrl(req.url),
        headers: req.headers,
      }),
    },

    // Added to the request's completion line, after the guard has run.
    customProps: (req: IncomingMessage) => {
      const principal = (req as AuthenticatedRequest).principal;
      return principal
        ? { tenant_id: principal.tenantId, user_id: principal.subject }
        : {};
    },

    customLogLevel: (_req, res, error) =>
      error || res.statusCode >= 500
        ? 'error'
        : res.statusCode >= 400
          ? 'warn'
          : 'info',

    // Probes every few seconds would drown everything else.
    autoLogging: {
      ignore: (req: IncomingMessage) => req.url?.startsWith('/health') ?? false,
    },

    transport:
      env.NODE_ENV === 'development' && !destination
        ? { target: 'pino-pretty', options: { singleLine: true } }
        : undefined,
  };

  return { pinoHttp: destination ? [options, destination] : options };
}
