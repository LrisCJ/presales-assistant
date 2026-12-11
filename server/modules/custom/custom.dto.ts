import { Transform, Type } from 'class-transformer';
import {
  IsArray,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

import {
  CUSTOM_CATEGORIES,
  CUSTOM_ITEM_TYPES,
  CUSTOM_PROJECT_STATUSES,
} from '@shared/api.interface';
import type {
  CreateCustomProjectItemRequest,
  CreateCustomProjectRequest,
  CustomAccessoryQuery,
  CustomScanRequest,
  ToggleCustomFavoriteRequest,
  UpdateCustomProjectRequest,
} from '@shared/api.interface';

export class CustomSearchQueryDto {
  @IsString()
  @MaxLength(200)
  q!: string;
}

export class CustomAccessoryQueryDto implements CustomAccessoryQuery {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  q?: string;

  @IsOptional()
  @Transform(({ obj, key, value }) => (obj[key] === '' ? undefined : value))
  @IsIn(CUSTOM_CATEGORIES)
  category?: 'wifi' | 'cellular' | 'storage' | 'camera' | 'io' | 'power' | 'cooling' | 'other';

  @IsOptional()
  @Transform(({ obj, key, value }) => (obj[key] === '' ? undefined : value))
  @IsIn(CUSTOM_ITEM_TYPES)
  itemType?: 'optional' | 'included' | 'custom' | 'alternative';

  @IsOptional()
  @IsString()
  @MaxLength(120)
  hostModel?: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  hostSku?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  limit?: number;
}

export class CustomScanDto implements CustomScanRequest {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  hostModel?: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  hostSku?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  url?: string;
}

export class CustomCandidateQueryDto {
  @IsOptional()
  @Transform(({ obj, key, value }) => (obj[key] === '' ? undefined : value))
  @IsIn(['pending', 'approved', 'rejected'])
  status?: 'pending' | 'approved' | 'rejected';

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}

export class ApproveCandidateDto {
  /** 审核人编辑后的条目；省略则使用抓取时的结果 */
  @IsOptional()
  @IsArray()
  @IsObject({ each: true })
  @Type(() => Object)
  items?: Record<string, unknown>[];
}

export class RejectCandidateDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  note?: string;
}

export class CustomProjectQueryDto {
  @IsOptional()
  @Transform(({ obj, key, value }) => (obj[key] === '' ? undefined : value))
  @IsIn(CUSTOM_PROJECT_STATUSES)
  status?: 'draft' | 'evaluating' | 'quoted' | 'transferred' | 'closed';

  @IsOptional()
  @IsString()
  @MaxLength(120)
  keyword?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}

export class CreateCustomProjectItemDto implements CreateCustomProjectItemRequest {
  @IsIn(['product', 'accessory'])
  itemKind!: 'product' | 'accessory';

  @IsOptional()
  @IsString()
  @MaxLength(32)
  sku?: string;

  @IsString()
  @MaxLength(200)
  productName!: string;

  @IsOptional()
  @IsString()
  accessoryId?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(999)
  quantity?: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}

export class CreateCustomProjectDto implements CreateCustomProjectRequest {
  @IsString()
  @MaxLength(200)
  title!: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  customer?: string;

  @IsString()
  @MaxLength(4000)
  requirement!: string;

  @IsOptional()
  @Transform(({ value }) =>
    Array.isArray(value)
      ? value
      : typeof value === 'string' && value
        ? [value]
        : [],
  )
  @IsArray()
  @IsString({ each: true })
  tags?: string[];

  @IsOptional()
  @IsIn(CUSTOM_PROJECT_STATUSES)
  status?: 'draft' | 'evaluating' | 'quoted' | 'transferred' | 'closed';

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  note?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateCustomProjectItemDto)
  items?: CreateCustomProjectItemDto[];
}

export class UpdateCustomProjectDto implements UpdateCustomProjectRequest {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  title?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  customer?: string;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  requirement?: string;

  @IsOptional()
  @Transform(({ value }) =>
    Array.isArray(value)
      ? value
      : typeof value === 'string' && value
        ? [value]
        : [],
  )
  @IsArray()
  @IsString({ each: true })
  tags?: string[];

  @IsOptional()
  @IsIn(CUSTOM_PROJECT_STATUSES)
  status?: 'draft' | 'evaluating' | 'quoted' | 'transferred' | 'closed';

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  note?: string;
}

export class AddCustomProjectItemsDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateCustomProjectItemDto)
  items!: CreateCustomProjectItemDto[];
}

export class ToggleCustomFavoriteDto implements ToggleCustomFavoriteRequest {
  @IsString()
  @MaxLength(32)
  sku!: string;

  @IsString()
  @MaxLength(200)
  productName!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  productUrl?: string;
}
