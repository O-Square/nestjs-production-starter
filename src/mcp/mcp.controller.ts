import {
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import type { AuthInfo } from '@modelcontextprotocol/sdk/server/auth/types.js';
import type { Response } from 'express';
import {
  type AuthenticatedRequest,
  ProtectedResource,
} from '../auth/decorators.js';
import { InjectEnv } from '../config/config.module.js';
import type { Env } from '../config/env.js';
import { ProjectsService } from '../projects/projects.service.js';
import { TasksService } from '../tasks/tasks.service.js';
import { registerTools } from './tools.js';

export const MCP_SERVER_INFO = {
  name: 'nestjs-production-starter',
  version: '0.1.0',
};

/**
 * The MCP endpoint, over Streamable HTTP, stateless: every POST gets a fresh
 * server and transport, so any API replica can answer any request and there
 * is no session to store. The global AuthGuard has already verified the
 * bearer token by the time a request gets here.
 */
@Controller('mcp')
@ProtectedResource('mcp')
export class McpController {
  constructor(
    private readonly projects: ProjectsService,
    private readonly tasks: TasksService,
    @InjectEnv() private readonly env: Env,
  ) {}

  @Post()
  async handle(@Req() req: AuthenticatedRequest, @Res() res: Response) {
    this.assertAllowedOrigin(req.headers.origin);

    const server = new McpServer(MCP_SERVER_INFO);
    registerTools(server, { projects: this.projects, tasks: this.tasks });
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      // Plain JSON responses: these tools answer at once, nothing to stream.
      enableJsonResponse: true,
    });
    res.on('close', () => {
      void transport.close();
      void server.close();
    });
    await server.connect(transport);

    // The verified principal, in the shape the SDK hands to tool handlers
    // as `extra.authInfo`. This is the only way the tenant reaches a tool.
    const principal = req.principal!;
    const auth: AuthInfo = {
      token: principal.token,
      clientId: principal.clientId ?? 'unknown',
      scopes: principal.scopes,
      expiresAt: principal.expiresAt,
      extra: { tenantId: principal.tenantId, subject: principal.subject },
    };
    await transport.handleRequest(Object.assign(req, { auth }), res, req.body);
  }

  @Get()
  get(@Res() res: Response) {
    methodNotAllowed(res);
  }

  @Delete()
  delete(@Res() res: Response) {
    methodNotAllowed(res);
  }

  /**
   * The MCP spec requires servers to check Origin, against DNS rebinding:
   * a web page the user visits must not be able to call this endpoint from
   * their browser. Desktop and CLI clients send no Origin header.
   */
  private assertAllowedOrigin(origin: string | undefined) {
    if (origin && !this.env.MCP_ALLOWED_ORIGINS.includes(origin)) {
      throw new ForbiddenException(`Origin ${origin} is not allowed`);
    }
  }
}

function methodNotAllowed(res: Response) {
  res
    .status(405)
    .set('Allow', 'POST')
    .json({
      jsonrpc: '2.0',
      error: {
        code: -32000,
        message: 'Method not allowed: this server is stateless, use POST',
      },
      id: null,
    });
}
