import { Module } from '@nestjs/common';

import { PresalesController } from './presales.controller';
import { PresalesDocService } from './presales-doc.service';
import { PresalesRecordService } from './presales-record.service';

@Module({
  controllers: [PresalesController],
  providers: [PresalesDocService, PresalesRecordService],
})
export class PresalesModule {}
