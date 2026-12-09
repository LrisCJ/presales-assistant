import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

import {
  MATERIAL_SOURCE_TYPES,
  MATERIAL_STATUSES,
  type CreateFileMaterialRequest,
  type CreateLinkMaterialRequest,
} from '@shared/api.interface';

const URL_PATTERN = /https?:\/\/[^\s]+/i;
const GITHUB_PATTERN = /github\.com\/[^/\s]+\/[^/\s]+/i;

export class CreateFileMaterialDto implements CreateFileMaterialRequest {
  @IsString()
  @Length(1, 300)
  fileName!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  title?: string;

  @IsString()
  @Length(1, 300)
  bucketId!: string;

  @IsString()
  @Length(1, 1000)
  filePath!: string;

  @IsString()
  @Length(1, 2000)
  downloadUrl!: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  fileSize?: number;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  tags?: string[];
}

export class CreateLinkMaterialDto implements CreateLinkMaterialRequest {
  @IsString()
  @MaxLength(2000)
  @Matches(URL_PATTERN, { message: '请粘贴包含 http:// 或 https:// 的链接' })
  url!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  title?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  tags?: string[];
}

export class CreateGitHubMaterialDto implements CreateLinkMaterialRequest {
  @IsString()
  @MaxLength(2000)
  @Matches(GITHUB_PATTERN, { message: '请输入有效的 GitHub 仓库链接' })
  url!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  title?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  tags?: string[];
}

export class MaterialListQueryDto {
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

  @IsOptional()
  @Transform(({ obj, key, value }) => (obj[key] === '' ? undefined : value))
  @IsString()
  @IsIn(MATERIAL_STATUSES)
  status?: 'pending' | 'processing' | 'ready' | 'failed';

  @IsOptional()
  @Transform(({ obj, key, value }) => (obj[key] === '' ? undefined : value))
  @IsString()
  @IsIn(MATERIAL_SOURCE_TYPES)
  sourceType?: 'file' | 'web_link' | 'lark_doc' | 'github_repo';

  @IsOptional()
  @Transform(({ obj, key, value }) => (obj[key] === '' ? undefined : value))
  @IsString()
  @MaxLength(200)
  search?: string;
}

export class EmbedRunDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(60)
  batchSize?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(5)
  rounds?: number;
}

export class ChunkListQueryDto {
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

export class ImportMaterialItemDto {
  @IsString()
  @Length(1, 300)
  fileName!: string;

  @IsString()
  @Length(1, 300)
  bucketId!: string;

  @IsString()
  @Length(1, 1000)
  filePath!: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  downloadUrl?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  title?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  @MaxLength(40, { each: true })
  tags?: string[];
}

export class ImportMaterialsDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => ImportMaterialItemDto)
  items!: ImportMaterialItemDto[];
}

export class ImportMaterialsManifestDto {
  @IsString()
  @Length(1, 300)
  bucketId!: string;

  @IsString()
  @Length(1, 1000)
  manifestPath!: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  offset?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit?: number;
}
