import { Transform, Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, IsUUID, Length, Max, MaxLength, Min } from 'class-validator';

import {
  OPTIMIZATION_DRAFT_STATUSES,
  QA_FEEDBACK_FILTERS,
  type CreateDraftRequest,
  type LowScoreQaQuery,
  type OptimizationDraftQuery,
  type QaFeedbackQuery,
  type UpdateDraftRequest,
} from '@shared/api.interface';

export class LowScoreQueryDto implements LowScoreQaQuery {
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
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  threshold?: number;
}

export class QaFeedbackQueryDto implements QaFeedbackQuery {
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
  @IsIn(QA_FEEDBACK_FILTERS)
  feedback?: 'positive' | 'negative' | 'none';
}

export class DraftQueryDto implements OptimizationDraftQuery {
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
  @IsIn(OPTIMIZATION_DRAFT_STATUSES)
  status?: 'pending' | 'adopted' | 'rejected';
}

export class CreateDraftDto implements CreateDraftRequest {
  @IsUUID()
  qaId!: string;
}

export class UpdateDraftDto implements UpdateDraftRequest {
  @IsOptional()
  @IsString()
  @Length(1, 20000)
  standardAnswer?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  reason?: string;

  @IsOptional()
  @IsString()
  @IsIn(OPTIMIZATION_DRAFT_STATUSES)
  status?: 'pending' | 'adopted' | 'rejected';
}
