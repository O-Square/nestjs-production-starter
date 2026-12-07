import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
  Logger,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Response } from 'express';
import { bearerChallenge, bearerToken } from './bearer.js';
import { type AuthenticatedRequest, IS_PUBLIC } from './decorators.js';
import {
  AuthUnavailableError,
  InvalidTokenError,
  MissingTenantError,
  TokenVerifier,
} from './token-verifier.js';

/**
 * Registered globally: every route needs a valid access token unless it is
 * marked @Public(). Forgetting a decorator fails closed, not open.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  private readonly logger = new Logger(AuthGuard.name);

  constructor(
    private readonly reflector: Reflector,
    private readonly verifier: TokenVerifier,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const http = context.switchToHttp();
    const request = http.getRequest<AuthenticatedRequest>();
    const response = http.getResponse<Response>();

    const token = bearerToken(request.headers.authorization);
    if (!token) {
      response.setHeader('WWW-Authenticate', bearerChallenge());
      throw new UnauthorizedException('A bearer token is required');
    }

    try {
      request.principal = await this.verifier.verify(token);
      return true;
    } catch (error) {
      if (error instanceof InvalidTokenError) {
        // The reason goes to our logs, not to the caller: "expired" vs "bad
        // signature" helps an attacker more than a legitimate client.
        this.logger.debug(`Rejected token: ${error.message}`);
        response.setHeader(
          'WWW-Authenticate',
          bearerChallenge({ error: 'invalid_token' }),
        );
        throw new UnauthorizedException('The access token is invalid');
      }
      if (error instanceof MissingTenantError) {
        throw new ForbiddenException(error.message);
      }
      if (error instanceof AuthUnavailableError) {
        this.logger.error(`Cannot verify tokens: ${error.message}`);
        throw new ServiceUnavailableException(
          'Authentication is temporarily unavailable',
        );
      }
      throw error;
    }
  }
}
