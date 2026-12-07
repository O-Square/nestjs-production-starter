import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AuthGuard } from './auth.guard.js';
import { OidcDiscovery } from './oidc-discovery.js';
import { TokenVerifier } from './token-verifier.js';

@Module({
  providers: [
    OidcDiscovery,
    TokenVerifier,
    { provide: APP_GUARD, useClass: AuthGuard },
  ],
  exports: [TokenVerifier],
})
export class AuthModule {}
