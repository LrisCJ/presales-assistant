import { APP_FILTER } from '@nestjs/core';
import { Module } from '@nestjs/common';
import { PlatformModule } from '@lark-apaas/fullstack-nestjs-core';

import { GlobalExceptionFilter } from './common/filters/exception.filter';
import { PresalesModule } from './modules/presales/presales.module';
import { ChatModule } from './modules/chat/chat.module';
import { CatalogModule } from './modules/catalog/catalog.module';
import { CustomModule } from './modules/custom/custom.module';
import { EvalModule } from './modules/eval/eval.module';
import { FaqModule } from './modules/faq/faq.module';
import { JetpackModule } from './modules/jetpack/jetpack.module';
import { MaterialsModule } from './modules/materials/materials.module';
import { ModelsModule } from './modules/models/models.module';
import { PagesModule } from './modules/pages/pages.module';
import { RagModule } from './modules/rag/rag.module';
import { ScoringModule } from './modules/scoring/scoring.module';
import { SelectionModule } from './modules/selection/selection.module';
import { SkuModule } from './modules/sku/sku.module';
import { ViewModule } from './modules/view/view.module';
import { WebSearchModule } from './modules/web-search/web-search.module';

@Module({
  imports: [
    // 平台 Module，提供平台能力
    PlatformModule.forRoot(),
    // ====== @route-section: business-modules START ======
    // Place all business modules here. Do NOT add fallback modules here.
    PresalesModule,
    MaterialsModule,
    ChatModule,
    EvalModule,
    RagModule,
    PagesModule,
    FaqModule,
    ScoringModule,
    ModelsModule,
    SkuModule,
    CatalogModule,
    CustomModule,
    SelectionModule,
    JetpackModule,
    WebSearchModule,
    // ====== @route-section: business-modules END ======

    // ⚠️ @route-order: last
    // ViewModule is the fallback route module, must be registered last.
    ViewModule,
  ],
  providers: [
    {
      provide: APP_FILTER,
      useClass: GlobalExceptionFilter,
    },
  ],
})
export class AppModule {}