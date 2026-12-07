import { Controller, Get } from '@nestjs/common';
import { Public } from '../auth/decorators.js';
import { InjectEnv } from '../config/config.module.js';
import type { Env } from '../config/env.js';

/**
 * OAuth 2.0 Protected Resource Metadata (RFC 9728): how an MCP client that
 * only knows the URL /mcp finds out which authorization server issues tokens
 * for it. The 401 from /mcp points here in its WWW-Authenticate header; the
 * client then reads Keycloak's own metadata and runs the login.
 *
 * Served at the path-specific location for /mcp and at the root, which some
 * clients try first.
 */
@Public()
@Controller('.well-known/oauth-protected-resource')
export class ProtectedResourceController {
  constructor(@InjectEnv() private readonly env: Env) {}

  @Get(['', 'mcp'])
  metadata() {
    return {
      resource: `${this.env.PUBLIC_URL}/mcp`,
      authorization_servers: [this.env.OIDC_ISSUER],
      bearer_methods_supported: ['header'],
      scopes_supported: ['openid'],
      resource_name: 'nestjs-production-starter (projects and tasks)',
    };
  }
}
