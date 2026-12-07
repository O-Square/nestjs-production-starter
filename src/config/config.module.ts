import { DynamicModule, Global, Inject, Module } from '@nestjs/common';
import type { Env } from './env.js';

export const ENV = Symbol('ENV');

/** Injects the validated config: `constructor(@InjectEnv() env: Env)`. */
export const InjectEnv = () => Inject(ENV);

/**
 * Holds the config that main.ts already validated. Taking the parsed object
 * (instead of reading process.env here) lets tests build the app with any
 * config they like, without touching global state.
 */
@Global()
@Module({})
export class ConfigModule {
  static forRoot(env: Env): DynamicModule {
    return {
      module: ConfigModule,
      providers: [{ provide: ENV, useValue: Object.freeze({ ...env }) }],
      exports: [ENV],
    };
  }
}
