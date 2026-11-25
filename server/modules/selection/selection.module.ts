import { Module } from '@nestjs/common';

import { PagesModule } from '../pages/pages.module';
import { SelectionGuideService } from './selection-guide.service';

@Module({
  imports: [PagesModule],
  providers: [SelectionGuideService],
  exports: [SelectionGuideService],
})
export class SelectionModule {}
