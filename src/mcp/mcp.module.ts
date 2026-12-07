import { Module } from '@nestjs/common';
import { ProjectsModule } from '../projects/projects.module.js';
import { TasksModule } from '../tasks/tasks.module.js';
import { McpController } from './mcp.controller.js';
import { ProtectedResourceController } from './protected-resource.controller.js';

/** Optional: loaded only when MCP_ENABLED=true. */
@Module({
  imports: [ProjectsModule, TasksModule],
  controllers: [McpController, ProtectedResourceController],
})
export class McpModule {}
