import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query, Req } from '@nestjs/common';
import { NeedLogin } from '@lark-apaas/fullstack-nestjs-core';
import type { Request } from 'express';

import type { ApproveFaqDraftResult, FaqDraft, FaqDraftListResult } from '@shared/api.interface';
import { FaqDraftListQueryDto, UpdateFaqDraftDto } from './faq.dto';
import { FaqDraftService } from './faq-draft.service';

@Controller('api/faq/drafts')
@NeedLogin()
export class FaqDraftController {
  constructor(private readonly draftService: FaqDraftService) {}

  @Get()
  list(@Query() query: FaqDraftListQueryDto): Promise<FaqDraftListResult> {
    return this.draftService.list({
      page: query.page ?? 1,
      pageSize: query.pageSize ?? 20,
    });
  }

  @Patch(':id')
  update(
    @Req() req: Request,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateFaqDraftDto,
  ): Promise<FaqDraft> {
    const { userId } = req.userContext;
    return this.draftService.update(id, userId, dto);
  }

  @Post(':id/approve')
  approve(
    @Req() req: Request,
    @Param('id', new ParseUUIDPipe()) id: string,
  ): Promise<ApproveFaqDraftResult> {
    const { userId } = req.userContext;
    return this.draftService.approve(id, userId);
  }

  @Delete(':id')
  async discard(
    @Param('id', new ParseUUIDPipe()) id: string,
  ): Promise<{ success: true }> {
    await this.draftService.discard(id);
    return { success: true };
  }
}
