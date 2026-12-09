import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';

import type {
  ConsistencyCheckRequest,
  ConsistencyIssueListQuery,
  FaqConflictCheckRequest,
  ResolveConsistencyIssueRequest,
} from '@shared/api.interface';
import {
  CONSISTENCY_ISSUE_STATUSES,
  CONSISTENCY_ORIGINS,
} from '@shared/api.interface';

export class ConsistencyCheckDto implements ConsistencyCheckRequest {
  @IsOptional()
  @IsString()
  @MaxLength(64)
  sku?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  productName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2048)
  productUrl?: string;
}

export class ConsistencyIssueListQueryDto implements ConsistencyIssueListQuery {
  @IsOptional()
  @IsString()
  @IsIn(CONSISTENCY_ISSUE_STATUSES)
  status?: 'pending' | 'applied' | 'ignored' | 'auto_filled';

  @IsOptional()
  @IsString()
  @IsIn(CONSISTENCY_ORIGINS)
  origin?: 'doc' | 'faq';

  @IsOptional()
  @IsString()
  @MaxLength(120)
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
  pageSize?: number;
}

export class FaqConflictCheckDto implements FaqConflictCheckRequest {
  @IsOptional()
  @IsString()
  @MaxLength(64)
  faqId?: string;
}

export class ResolveConsistencyIssueDto implements ResolveConsistencyIssueRequest {
  @IsString()
  @IsIn(['accept', 'keep'])
  action!: 'accept' | 'keep';

  @IsOptional()
  @IsString()
  @MaxLength(500)
  value?: string;
}
