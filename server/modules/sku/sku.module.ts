import { Module } from '@nestjs/common';
import { ProductDocService } from './product-doc.service';
import { ProductLinkService } from './product-link.service';
import { ProductSpecService } from './product-spec.service';
import { SkuController } from './sku.controller';
import { SkuService } from './sku.service';

@Module({
  controllers: [SkuController],
  providers: [SkuService, ProductDocService, ProductSpecService, ProductLinkService],
  exports: [SkuService, ProductDocService, ProductSpecService, ProductLinkService],
})
export class SkuModule {}
