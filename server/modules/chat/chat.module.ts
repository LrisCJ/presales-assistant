import { Module } from '@nestjs/common';

import { FaqModule } from '../faq/faq.module';
import { JetpackModule } from '../jetpack/jetpack.module';
import { ModelsModule } from '../models/models.module';
import { PagesModule } from '../pages/pages.module';
import { PresalesModule } from '../presales/presales.module';
import { RagModule } from '../rag/rag.module';
import { ScoringModule } from '../scoring/scoring.module';
import { SelectionModule } from '../selection/selection.module';
import { SkuModule } from '../sku/sku.module';
import { WebSearchModule } from '../web-search/web-search.module';
import { ChatController } from './chat.controller';
import { ChatService } from './chat.service';
import { ContextResolverService } from './context-resolver.service';
import { PolicyRouterService } from './policy-router';

@Module({
  imports: [
    RagModule,
    ScoringModule,
    PagesModule,
    PresalesModule,
    FaqModule,
    WebSearchModule,
    ModelsModule,
    SkuModule,
    SelectionModule,
    JetpackModule,
  ],
  controllers: [ChatController],
  providers: [ChatService, PolicyRouterService, ContextResolverService],
  exports: [ChatService],
})
export class ChatModule {}
