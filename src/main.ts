import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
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
const app = await NestFactory.create(AppModule.forRoot(env));
app.enableShutdownHooks();
await app.listen(env.PORT);
