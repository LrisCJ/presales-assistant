import { Module } from '@nestjs/common';

import { SearchIntentService } from './search-intent';
import { WebSearchService } from './web-search.service';

@Module({
  providers: [WebSearchService, SearchIntentService],
  exports: [WebSearchService, SearchIntentService],
})
export class WebSearchModule {}
