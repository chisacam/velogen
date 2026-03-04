import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { SourcesService } from "./sources/sources.service";
import { DatabaseService } from "./database/database.service";
import { SessionsService } from "./sessions/sessions.service";
import { ContentIngestionService } from "./sync/content-ingestion.service";
import { GenerationService } from "./generation/generation.service";
import { AgentRunnerService } from "./generation/agent-runner.service";
import { ImageGenService } from "./generation/image-gen.service";
import { SourcesController } from "./sources/sources.controller";
import { SessionsController } from "./sessions/sessions.controller";
import { PostsController } from "./sessions/posts.controller";
import { GenerationController } from "./generation/generation.controller";
import { ImagesController } from "./generation/images.controller";
import { AgentsController } from "./generation/agents.controller";
import { AgentConfigService } from "./generation/agent-config.service";
import { AgentApiService } from "./generation/agent-api.service";
import { RuleRouterService } from "./generation/rule-router.service";

@Module({
  imports: [ConfigModule.forRoot({ isGlobal: true })],
  controllers: [
    SourcesController,
    SessionsController,
    PostsController,
    GenerationController,
    ImagesController,
    AgentsController
  ],
  providers: [
    DatabaseService,
    SourcesService,
    SessionsService,
    ContentIngestionService,
    GenerationService,
    AgentRunnerService,
    AgentConfigService,
    AgentApiService,
    RuleRouterService,
    ImageGenService
  ]
})
export class AppModule { }
