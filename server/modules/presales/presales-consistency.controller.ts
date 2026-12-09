import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { NeedLogin } from '@lark-apaas/fullstack-nestjs-core';
import type { Request } from 'express';

import type {
  ConsistencyCandidate,
  ConsistencyCheckResult,
  ConsistencyIssue,
  ConsistencyIssueListResponse,
  ConsistencySummary,
  FaqConflictCheckResult,
} from '@shared/api.interface';

import {
  ConsistencyCheckDto,
  ConsistencyIssueListQueryDto,
  FaqConflictCheckDto,
  ResolveConsistencyIssueDto,
} from './dto/presales-consistency.dto';
import { PresalesConsistencyService } from './presales-consistency.service';

@Controller('api/presales/consistency')
export class PresalesConsistencyController {
  constructor(
    private readonly consistencyService: PresalesConsistencyService,
  ) {}

  /** 预警依据：待确认冲突数、近 7 天自动补充数 */
  @Get('summary')
  getSummary(): Promise<ConsistencySummary> {
    return this.consistencyService.summary();
  }

  /** 可发起检测的产品（参数对比表产品列 + 资料库产品） */
  @Get('candidates')
  getCandidates(): Promise<ConsistencyCandidate[]> {
    return this.consistencyService.candidates();
  }

  @Get('issues')
  listIssues(
    @Query() query: ConsistencyIssueListQueryDto,
  ): Promise<ConsistencyIssueListResponse> {
    return this.consistencyService.list(query);
  }

  /** 检测一个产品：冲突留待人工确认，缺失参数自动补进资料库 */
  @NeedLogin()
  @Post('check')
  check(
    @Req() req: Request,
    @Body() dto: ConsistencyCheckDto,
  ): Promise<ConsistencyCheckResult> {
    return this.consistencyService.check(dto, req.userContext.userId);
  }

  /** 检测 FAQ 回答与资料库的冲突与缺失；不传 faqId 时批量检测最近收录的 FAQ */
  @NeedLogin()
  @Post('faq-check')
  checkFaq(
    @Req() req: Request,
    @Body() dto: FaqConflictCheckDto,
  ): Promise<FaqConflictCheckResult> {
    const operator: string = req.userContext.userId;
    return dto.faqId
      ? this.consistencyService.checkFaq(dto.faqId, operator)
      : this.consistencyService.checkFaqBulk(operator);
  }

  /** 某条 FAQ 仍待确认的冲突 */
  @Get('faq/:faqId/issues')
  getFaqIssues(
    @Param('faqId') faqId: string,
  ): Promise<ConsistencyIssue[]> {
    return this.consistencyService.faqIssues(faqId);
  }

  /** 人工确认：采用来源值更新资料，或保留资料库值 */
  @NeedLogin()
  @Post('issues/:id/resolve')
  resolve(
    @Req() req: Request,
    @Param('id') id: string,
    @Body() dto: ResolveConsistencyIssueDto,
  ): Promise<ConsistencyIssue> {
    return this.consistencyService.resolve(id, dto, req.userContext.userId);
  }
}
