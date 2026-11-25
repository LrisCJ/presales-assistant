import { Transform, Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

import {
  FAQ_REVIEW_ACTIONS,
  FAQ_STATUSES,
  type CreateFaqRequest,
  type FaqListQuery,
  type ReviewFaqRequest,
  type UpdateFaqDraftRequest,
  type UpdateFaqRequest,
} from '@shared/api.interface';

export class CreateFaqDto implements CreateFaqRequest {
  @IsString()
  @Length(2, 500)
  question!: string;

  @IsString()
  @MaxLength(500)
  keywords!: string;

  @IsString()
  @Length(1, 20000)
  answer!: string;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  sourceSessionId?: string;
}

export class UpdateFaqDto implements UpdateFaqRequest {
  @IsOptional()
  @IsString()
  @Length(2, 500)
  question?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  keywords?: string;

  @IsOptional()
  @IsString()
  @Length(1, 20000)
  answer?: string;
}

export class UpdateFaqDraftDto implements UpdateFaqDraftRequest {
  @IsOptional()
  @IsString()
  @Length(2, 500)
  question?: string;

  @IsOptional()
  @IsString()
  @Length(1, 20000)
  answer?: string;
}

export class ReviewFaqDto implements ReviewFaqRequest {
  @IsString()
  @IsIn(FAQ_REVIEW_ACTIONS)
  action!: 'approve' | 'reject';

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;
}

export class FaqListQueryDto implements FaqListQuery {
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
  @IsIn(FAQ_STATUSES)
  status?: 'pending' | 'approved' | 'rejected';

  @IsOptional()
  @Transform(({ obj, key, value }) => (obj[key] === '' ? undefined : value))
  @IsString()
  @MaxLength(200)
  keyword?: string;
}

export class FaqDraftListQueryDto {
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
