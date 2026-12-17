import type { NestExpressApplication } from '@nestjs/platform-express';

/**
 * HTTP-level settings for the app, shared by main.ts and the integration
 * tests, so the tests exercise the app exactly as it is configured in
 * production.
 */
export function configureApp(
  app: NestExpressApplication,
): NestExpressApplication {
  // Don't advertise the framework: X-Powered-By: Express helps nobody but a
  // scanner looking for known vulnerabilities.
  app.disable('x-powered-by');
  // Close the database pool and finish in-flight requests on SIGTERM, which
  // is how containers are stopped.
  app.enableShutdownHooks();
  return app;
}
