import { Body, Controller, Get, Param, Post, Req } from '@nestjs/common';
import { NeedLogin } from '@lark-apaas/fullstack-nestjs-core';
import type { Request } from 'express';

import type {
  CatalogAuditResponse,
  CatalogCandidate,
  CatalogScanResult,
} from '@shared/api.interface';

import { CatalogService } from './catalog.service';
import {
  ApproveCatalogCandidateDto,
  RejectCatalogCandidateDto,
} from './dto/catalog.dto';

@Controller('api/catalog')
export class CatalogController {
  constructor(private readonly catalogService: CatalogService) {}

  /** 对账概览：三张表的数量与差异、待确认候选型号 */
  @Get('audit')
  getAudit(): Promise<CatalogAuditResponse> {
    return this.catalogService.audit();
  }

  /** 从资料库与 FAQ 库识别资料库里没有的型号，生成待确认候选 */
  @NeedLogin()
  @Post('scan')
  scan(@Req() req: Request): Promise<CatalogScanResult> {
    return this.catalogService.scan(req.userContext.userId);
  }

  /** 确认入库：写入 SKU 目录 */
  @NeedLogin()
  @Post('candidates/:id/approve')
  approve(
    @Req() req: Request,
    @Param('id') id: string,
    @Body() dto: ApproveCatalogCandidateDto,
  ): Promise<CatalogCandidate> {
    return this.catalogService.approve(id, req.userContext.userId, dto);
  }

  /** 忽略候选，不再打扰；后续重新扫描只累加命中次数 */
  @NeedLogin()
  @Post('candidates/:id/reject')
  reject(
    @Req() req: Request,
    @Param('id') id: string,
    @Body() dto: RejectCatalogCandidateDto,
  ): Promise<CatalogCandidate> {
    return this.catalogService.reject(id, req.userContext.userId, dto.note ?? '');
  }
}
