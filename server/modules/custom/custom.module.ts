import { Module } from '@nestjs/common';

import { RagModule } from '../rag/rag.module';
import { SkuModule } from '../sku/sku.module';
import { CustomAccessoryService } from './custom-accessory.service';
import { CustomController } from './custom.controller';
import { CustomFavoriteService } from './custom-favorite.service';
import { CustomProjectService } from './custom-project.service';
import { CustomSearchService } from './custom-search.service';

@Module({
  imports: [SkuModule, RagModule],
  controllers: [CustomController],
  providers: [
    CustomSearchService,
    CustomAccessoryService,
    CustomProjectService,
    CustomFavoriteService,
  ],
  exports: [CustomSearchService, CustomAccessoryService],
})
export class CustomModule {}
