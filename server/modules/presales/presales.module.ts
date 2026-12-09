import { Module } from '@nestjs/common';

import { RagModule } from '../rag/rag.module';
import { SkuModule } from '../sku/sku.module';
import { BoardLibraryService } from './board-library.service';
import { DocAnalyzerService } from './doc-analyzer.service';
import { DocFinderService } from './doc-finder.service';
import { KnowledgeCardService } from './knowledge-card.service';
import { LinkCandidateService } from './link-candidate.service';
import { ParamMatrixController } from './param-matrix.controller';
import { ParamMatrixService } from './param-matrix.service';
import { PresalesConsistencyController } from './presales-consistency.controller';
import { PresalesConsistencyService } from './presales-consistency.service';
import { PresalesController } from './presales.controller';
import { PresalesDocService } from './presales-doc.service';
import { PresalesRecordService } from './presales-record.service';
import { ProductContextService } from './product-context.service';

@Module({
  imports: [RagModule, SkuModule],
  controllers: [PresalesController, ParamMatrixController, PresalesConsistencyController],
  providers: [
    PresalesDocService,
    PresalesRecordService,
    DocAnalyzerService,
    ProductContextService,
    ParamMatrixService,
    PresalesConsistencyService,
    BoardLibraryService,
    DocFinderService,
    KnowledgeCardService,
    LinkCandidateService,
  ],
  exports: [PresalesDocService, PresalesConsistencyService],
})
export class PresalesModule {}
