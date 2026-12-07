import {
  createParamDecorator,
  type ExecutionContext,
  SetMetadata,
} from '@nestjs/common';
import type { Request } from 'express';
import type { TenantId } from '../tenancy/tenant-id.js';
import type { Principal } from './principal.js';

export const IS_PUBLIC = 'auth:isPublic';

/**
 * Opts a route out of authentication. Every route is protected by default;
 * this is the only way out, so `grep @Public` lists every open door.
 */
export const Public = () => SetMetadata(IS_PUBLIC, true);

export interface AuthenticatedRequest extends Request {
  principal?: Principal;
}

function principalOf(context: ExecutionContext): Principal {
  const { principal } = context
    .switchToHttp()
    .getRequest<AuthenticatedRequest>();
  // Only reachable on a @Public() route, which is a programming error.
  if (!principal) throw new Error('No principal on a protected route');
  return principal;
}

/** The verified caller. */
export const CurrentPrincipal = createParamDecorator(
  (_data: unknown, context: ExecutionContext): Principal =>
    principalOf(context),
);

/** The caller's tenant, from the verified token. Never from the request. */
export const CurrentTenant = createParamDecorator(
  (_data: unknown, context: ExecutionContext): TenantId =>
    principalOf(context).tenantId,
);
