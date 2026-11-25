import { Module } from '@nestjs/common';

import { PagesModule } from '../pages/pages.module';
import { JetpackFlashService } from './jetpack-flash.service';

@Module({
  imports: [PagesModule],
  providers: [JetpackFlashService],
  exports: [JetpackFlashService],
})
export class JetpackModule {}
