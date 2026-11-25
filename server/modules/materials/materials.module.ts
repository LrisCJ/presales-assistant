import { Module } from '@nestjs/common';

import { RagModule } from '../rag/rag.module';
import { MaterialIngestionService } from './material-ingestion.service';
import { MaterialsController } from './materials.controller';
import { MaterialsService } from './materials.service';

@Module({
  imports: [RagModule],
  controllers: [MaterialsController],
  providers: [MaterialsService, MaterialIngestionService],
  exports: [MaterialIngestionService],
})
export class MaterialsModule {}
