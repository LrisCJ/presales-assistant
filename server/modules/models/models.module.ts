import { Module } from '@nestjs/common';

import { ModelRelationsService } from './model-relations.service';
import { ModelsController } from './models.controller';

@Module({
  controllers: [ModelsController],
  providers: [ModelRelationsService],
  exports: [ModelRelationsService],
})
export class ModelsModule {}
