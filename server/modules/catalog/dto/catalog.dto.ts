import { IsOptional, IsString, MaxLength } from 'class-validator';

import type { ApproveCatalogCandidateRequest } from '@shared/api.interface';

export class ApproveCatalogCandidateDto
  implements ApproveCatalogCandidateRequest
{
  @IsOptional()
  @IsString()
  @MaxLength(60)
  sku?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  productName?: string;
}

export class RejectCatalogCandidateDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  note?: string;
}
