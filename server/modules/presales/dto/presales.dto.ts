import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

import {
  BOARD_FILE_CATEGORIES,
  DOC_ANALYZE_MAX_FILES,
  DOC_CATEGORIES,
  DOC_IMPORT_MAX_FILES,
  DOC_STATUSES,
  MATRIX_TABLE_KEYS,
  PRESALES_RECORD_TYPES,
} from '@shared/api.interface';
import type {
  AnalyzeDocRequest,
  BoardLibraryQuery,
  CreateDocRequest,
  CreateRecordRequest,
  DocListQuery,
  MatrixQuery,
  MatrixTableKey,
  RecordListQuery,
} from '@shared/api.interface';

const emptyToUndefined = ({
  obj,
  key,
  value,
}: {
  obj: Record<string, unknown>;
  key: string;
  value: unknown;
}): unknown => (obj[key] === '' ? undefined : value);

export class DocListQueryDto implements DocListQuery {
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  @MaxLength(80)
  keyword?: string;

  @IsOptional()
  @Transform(emptyToUndefined)
  @IsIn(DOC_CATEGORIES)
  category?: 'robot' | 'edge_ai' | 'sensor' | 'module' | 'software' | 'other';

  @IsOptional()
  @Transform(emptyToUndefined)
  @IsIn(DOC_STATUSES)
  status?: 'published' | 'draft';

  @IsOptional()
  @Transform(({ obj, key }) =>
    obj[key] === 'true' ? true : obj[key] === 'false' ? false : obj[key],
  )
  @IsBoolean()
  inProductLine?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(60)
  pageSize?: number;
}

export class CreateDocDto implements CreateDocRequest {
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  model?: string;

  @IsIn(DOC_CATEGORIES)
  category!: 'robot' | 'edge_ai' | 'sensor' | 'module' | 'software' | 'other';

  @IsOptional()
  @IsString()
  @MaxLength(500)
  summary?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(12)
  @IsString({ each: true })
  highlights?: string[];

  @IsOptional()
  @IsString()
  @MaxLength(8000)
  specs?: string;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  scenarios?: string;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  faq?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(12)
  @IsString({ each: true })
  tags?: string[];

  @IsOptional()
  @IsBoolean()
  inProductLine?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  productUrl?: string;

  @IsOptional()
  @IsIn(DOC_STATUSES)
  status?: 'published' | 'draft';
}

export class UpdateDocDto implements Partial<CreateDocRequest> {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  model?: string;

  @IsOptional()
  @IsIn(DOC_CATEGORIES)
  category?: 'robot' | 'edge_ai' | 'sensor' | 'module' | 'software' | 'other';

  @IsOptional()
  @IsString()
  @MaxLength(500)
  summary?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(12)
  @IsString({ each: true })
  highlights?: string[];

  @IsOptional()
  @IsString()
  @MaxLength(8000)
  specs?: string;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  scenarios?: string;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  faq?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(12)
  @IsString({ each: true })
  tags?: string[];

  @IsOptional()
  @IsBoolean()
  inProductLine?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  productUrl?: string;

  @IsOptional()
  @IsIn(DOC_STATUSES)
  status?: 'published' | 'draft';
}

export class AiContextDto {
  @IsString()
  @MinLength(2)
  @MaxLength(4000)
  question!: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsString({ each: true })
  docIds?: string[];

  @IsOptional()
  @IsIn(['question', 'solution'])
  mode?: 'question' | 'solution';
}

export class RecordListQueryDto implements RecordListQuery {
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsIn(PRESALES_RECORD_TYPES)
  type?: 'question' | 'solution';

  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  @MaxLength(80)
  keyword?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(60)
  pageSize?: number;
}

export class CreateRecordDto implements CreateRecordRequest {
  @IsIn(PRESALES_RECORD_TYPES)
  type!: 'question' | 'solution';

  @IsString()
  @MinLength(1)
  @MaxLength(200)
  title!: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  customer?: string;

  @IsString()
  @MinLength(1)
  @MaxLength(6000)
  input!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(30000)
  content!: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsString({ each: true })
  docIds?: string[];
}

export class AnalyzeDocFileDto {
  @IsString()
  @MinLength(1)
  @MaxLength(300)
  fileName!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(200)
  bucketId!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(1000)
  filePath!: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  downloadUrl?: string;
}

export class AnalyzeDocDto implements AnalyzeDocRequest {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(DOC_ANALYZE_MAX_FILES)
  @ValidateNested({ each: true })
  @Type(() => AnalyzeDocFileDto)
  files!: AnalyzeDocFileDto[];
}

export class ImportDocsDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(DOC_IMPORT_MAX_FILES)
  @ValidateNested({ each: true })
  @Type(() => AnalyzeDocFileDto)
  files!: AnalyzeDocFileDto[];
}

export class MatrixQueryDto implements MatrixQuery {
  @IsOptional()
  @IsIn(MATRIX_TABLE_KEYS)
  tableKey?: 'whole' | 'board' | 'module';

  @IsOptional()
  @IsString()
  @MaxLength(80)
  keyword?: string;
}

export class BoardLibraryQueryDto implements BoardLibraryQuery {
  @IsOptional()
  @IsString()
  @MaxLength(80)
  keyword?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  board?: string;

  @IsOptional()
  @Transform(({ obj, key, value }) =>
    obj[key] === '' || obj[key] === 'all' ? undefined : value,
  )
  @IsIn(BOARD_FILE_CATEGORIES)
  category?:
    | 'schematic'
    | '3d'
    | 'layout'
    | 'datasheet'
    | 'mechanical'
    | 'manual'
    | 'certificate'
    | 'firmware'
    | 'readme'
    | 'other';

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
