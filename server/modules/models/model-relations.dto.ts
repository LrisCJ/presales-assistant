import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

import {
  MODEL_RELATION_STATUSES,
  type ImportModelRelationsRequest,
  type ReviewModelRelationsRequest,
  type WikiCardInput,
} from '@shared/api.interface';

export class WikiCardDto implements WikiCardInput {
  @IsString()
  @Length(1, 60)
  category!: string;

  @IsString()
  @Length(1, 200)
  name!: string;

  @IsString()
  @Length(1, 1000)
  detailUrl!: string;
}

export class ImportModelRelationsDto implements ImportModelRelationsRequest {
  @IsString()
  @MaxLength(1000)
  pageUrl!: string;

  @IsArray()
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => WikiCardDto)
  cards!: WikiCardDto[];
}

export class ModelRelationListQueryDto {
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
  @IsIn(MODEL_RELATION_STATUSES)
  status?: 'pending' | 'approved' | 'rejected';

  @IsOptional()
  @Transform(({ obj, key, value }) => (obj[key] === '' ? undefined : value))
  @IsString()
  @MaxLength(120)
  keyword?: string;
}

export class ReviewModelRelationsDto implements ReviewModelRelationsRequest {
  @IsArray()
  @ArrayMaxSize(500)
  @IsUUID('4', { each: true })
  ids!: string[];

  @IsIn(['approve', 'reject'])
  action!: 'approve' | 'reject';

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}
