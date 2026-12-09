import { Body, Controller, Get, NotFoundException, Param, Post, Query } from '@nestjs/common';
import { NeedLogin } from '@lark-apaas/fullstack-nestjs-core';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import {
  PRODUCT_CATEGORIES,
  type ProductDocument,
  type SkuImportResult,
  type SkuListResult,
  type SkuProduct,
} from '@shared/api.interface';
import { ProductDocService, type ProductDocResult } from './product-doc.service';
import { SkuService, type SkuRow } from './sku.service';

export class SkuListQueryDto {
  @IsOptional()
  @IsString()
  keyword?: string;

  @IsOptional()
  @Transform(({ obj, key, value }) => (obj[key] === '' ? undefined : value))
  @IsIn(PRODUCT_CATEGORIES)
  category?: 'whole' | 'board' | 'accessory';

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize?: number;
}

export class SkuImportRowDto {
  @IsString()
  sku!: string;

  @IsString()
  productName!: string;

  @IsOptional()
  @IsString()
  productUrl?: string;

  @IsOptional()
  @IsString()
  productLine?: string;

  @IsOptional()
  @IsString()
  productStage?: string;

  @IsOptional()
  @IsString()
  team?: string;

  @IsOptional()
  @IsString()
  statusNote?: string;
}

export class SkuImportRequestDto {
  @IsArray()
  @ArrayMaxSize(1000)
  @ValidateNested({ each: true })
  @Type(() => SkuImportRowDto)
  rows!: SkuImportRowDto[];
}

@Controller('api/sku')
@NeedLogin()
export class SkuController {
  constructor(
    private readonly skuService: SkuService,
    private readonly productDocService: ProductDocService,
  ) {}

  @Get()
  async list(@Query() query: SkuListQueryDto): Promise<SkuListResult> {
    return this.skuService.list({
      keyword: query.keyword,
      category: query.category,
      page: query.page,
      pageSize: query.pageSize,
    });
  }

  @Post('import')
  async import(@Body() dto: SkuImportRequestDto): Promise<SkuImportResult> {
    return this.skuService.importRows({ rows: dto.rows });
  }

  @Get(':sku')
  async detail(@Param('sku') sku: string): Promise<SkuProduct> {
    const product: SkuProduct | null = await this.skuService.findBySku(sku);
    if (!product) {
      throw new NotFoundException(`SKU 不存在：${sku}`);
    }
    return product;
  }

  @Post(':sku/documents')
  async refreshDocuments(
    @Param('sku') sku: string,
  ): Promise<{ documents: ProductDocument[]; wikiUrl: string | null }> {
    const row: SkuRow | null = await this.skuService.findRowBySku(sku);
    if (!row) {
      throw new NotFoundException(`SKU 不存在：${sku}`);
    }
    const result: ProductDocResult = await this.productDocService.loadFor(row, true);
    return { documents: result.documents, wikiUrl: result.wikiUrl };
  }
}
