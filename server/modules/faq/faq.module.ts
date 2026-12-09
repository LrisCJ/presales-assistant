import { Module } from '@nestjs/common';

import { PresalesModule } from '../presales/presales.module';
import { FaqMatcherService } from './faq-matcher.service';
import { FaqController } from './faq.controller';
import { FaqDraftController } from './faq-draft.controller';
import { FaqDraftService } from './faq-draft.service';
import { FaqService } from './faq.service';

@Module({
  imports: [PresalesModule],
  controllers: [FaqDraftController, FaqController],
  providers: [FaqService, FaqMatcherService, FaqDraftService],
  exports: [FaqMatcherService, FaqDraftService],
})
export class FaqModule {}
