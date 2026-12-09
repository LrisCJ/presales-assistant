import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';

import {
  DOC_CATEGORIES,
  LINK_CANDIDATE_STATUSES,
} from '@shared/api.interface';
import type {
  ApproveLinkCandidateRequest,
  LinkCandidateListQuery,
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

export class LinkCandidateListQueryDto implements LinkCandidateListQuery {
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  @IsIn(LINK_CANDIDATE_STATUSES)
  status?: 'pending' | 'approved' | 'rejected';

  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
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
  @Max(50)
  pageSize?: number;
}

export class ApproveLinkCandidateDto implements ApproveLinkCandidateRequest {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsString()
  model?: string;

  @IsOptional()
  @IsIn(DOC_CATEGORIES)
  category?: 'robot' | 'edge_ai' | 'sensor' | 'module' | 'software' | 'other';

  @IsOptional()
  @Transform(({ obj, key }) =>
    obj[key] === 'true' ? true : obj[key] === 'false' ? false : obj[key],
  )
  @IsBoolean()
  inProductLine?: boolean;
}
