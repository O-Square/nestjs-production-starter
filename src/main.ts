import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module.js';
import { configureApp } from './app.setup.js';
import { InvalidEnvError, parseEnv, type Env } from './config/env.js';

function loadEnvOrExit(): Env {
  try {
    return parseEnv(process.env);
  } catch (error) {
    if (error instanceof InvalidEnvError) {
      // The logger isn't up yet, and this is the one message that matters.
      process.stderr.write(`${error.message}\n`);
      process.exit(1);
    }
    throw error;
  }
}

const env = loadEnvOrExit();
// Buffer Nest's own startup messages until pino is ready, so every line,
// including "Nest application successfully started", is structured JSON.
const app = await NestFactory.create<NestExpressApplication>(
  AppModule.forRoot(env),
  { bufferLogs: true },
);
app.useLogger(app.get(Logger));
configureApp(app);
await app.listen(env.PORT);
