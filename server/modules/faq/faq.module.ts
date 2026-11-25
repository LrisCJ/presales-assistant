import { Module } from '@nestjs/common';

import { FaqMatcherService } from './faq-matcher.service';
import { FaqController } from './faq.controller';
import { FaqDraftController } from './faq-draft.controller';
import { FaqDraftService } from './faq-draft.service';
import { FaqService } from './faq.service';

@Module({
  controllers: [FaqDraftController, FaqController],
  providers: [FaqService, FaqMatcherService, FaqDraftService],
  exports: [FaqMatcherService, FaqDraftService],
})
export class FaqModule {}
