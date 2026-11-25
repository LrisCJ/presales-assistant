import { Module } from '@nestjs/common';
import { ProductDocService } from './product-doc.service';
import { SkuController } from './sku.controller';
import { SkuService } from './sku.service';

@Module({
  controllers: [SkuController],
  providers: [SkuService, ProductDocService],
  exports: [SkuService, ProductDocService],
})
export class SkuModule {}
