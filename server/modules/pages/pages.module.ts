import { Module } from '@nestjs/common';

import { RagModule } from '../rag/rag.module';
import { PageIndexService } from './page-index.service';
import { PagesController } from './pages.controller';

@Module({
  imports: [RagModule],
  controllers: [PagesController],
  providers: [PageIndexService],
  exports: [PageIndexService],
})
export class PagesModule {}
