import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Req } from '@nestjs/common';
import { NeedLogin } from '@lark-apaas/fullstack-nestjs-core';
import { Transform, Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import type { Request } from 'express';

import type {
  AdoptDraftResult,
  CreateDraftResult,
  LowScoreQaListResult,
  OptimizationDraft,
  OptimizationDraftListResult,
  QaFeedbackListResult,
  QualityGapListResult,
  QualityGapQuery,
  RecalculateResult,
  SuspectSourceListResult,
  SuspectSourceQuery,
} from '@shared/api.interface';
import { QUALITY_GAP_TYPES } from '@shared/api.interface';
import {
  CreateDraftDto,
  DraftQueryDto,
  LowScoreQueryDto,
  QaFeedbackQueryDto,
  UpdateDraftDto,
} from './scoring.dto';
import { ScoringService } from './scoring.service';

class QualityGapQueryDto implements QualityGapQuery {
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
  @IsIn(QUALITY_GAP_TYPES)
  type?: 'low-confidence' | 'no-evidence' | 'negative';
}

class SuspectSourceQueryDto implements SuspectSourceQuery {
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

@Controller('api/scoring')
@NeedLogin()
export class ScoringController {
  constructor(private readonly scoringService: ScoringService) {}

  @Get('low-score')
  lowScore(@Query() query: LowScoreQueryDto): Promise<LowScoreQaListResult> {
    return this.scoringService.listLowScore({
      page: query.page ?? 1,
      pageSize: query.pageSize ?? 10,
      threshold: query.threshold,
    });
  }

  @Get('qa-feedback')
  qaFeedback(@Query() query: QaFeedbackQueryDto): Promise<QaFeedbackListResult> {
    return this.scoringService.listQaFeedback({
      page: query.page ?? 1,
      pageSize: query.pageSize ?? 20,
      feedback: query.feedback,
    });
  }

  @Post('recalculate')
  recalculate(@Req() req: Request): Promise<RecalculateResult> {
    const { userId } = req.userContext;
    return this.scoringService.recalculatePending(userId);
  }

  @Get('quality-gaps')
  qualityGaps(@Query() query: QualityGapQueryDto): Promise<QualityGapListResult> {
    return this.scoringService.listQualityGaps({
      page: query.page ?? 1,
      pageSize: query.pageSize ?? 20,
      type: query.type,
    });
  }

  @Get('suspect-sources')
  suspectSources(@Query() query: SuspectSourceQueryDto): Promise<SuspectSourceListResult> {
    return this.scoringService.listSuspectSources({
      page: query.page ?? 1,
      pageSize: query.pageSize ?? 20,
    });
  }

  @Delete('suspect-sources/:chunkId')
  async clearSuspectSource(@Param('chunkId') chunkId: string): Promise<{ cleared: boolean }> {
    await this.scoringService.clearSuspectSource(chunkId);
    return { cleared: true };
  }

  @Get('drafts')
  drafts(@Query() query: DraftQueryDto): Promise<OptimizationDraftListResult> {
    return this.scoringService.listDrafts({
      page: query.page ?? 1,
      pageSize: query.pageSize ?? 10,
      status: query.status,
    });
  }

  @Post('drafts')
  createDraft(@Body() dto: CreateDraftDto): Promise<CreateDraftResult> {
    return this.scoringService.createDraft(dto.qaId);
  }

  @Patch('drafts/:id')
  updateDraft(
    @Param('id') id: string,
    @Body() dto: UpdateDraftDto,
  ): Promise<OptimizationDraft> {
    return this.scoringService.updateDraft(id, dto);
  }

  @Post('drafts/:id/adopt')
  adoptDraft(@Req() req: Request, @Param('id') id: string): Promise<AdoptDraftResult> {
    const { userId } = req.userContext;
    return this.scoringService.adoptDraft(id, userId);
  }
}
