import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { NeedLogin } from '@lark-apaas/fullstack-nestjs-core';
import type { Request } from 'express';

import type {
  FaqItem,
  FaqListResult,
  FaqSourceResult,
} from '@shared/api.interface';
import { CreateFaqDto, FaqListQueryDto, ReviewFaqDto, UpdateFaqDto } from './faq.dto';
import { FaqService } from './faq.service';

@Controller('api/faq')
@NeedLogin()
export class FaqController {
  constructor(private readonly faqService: FaqService) {}

  @Post()
  create(@Req() req: Request, @Body() dto: CreateFaqDto): Promise<FaqItem> {
    const { userId } = req.userContext;
    return this.faqService.create(userId, dto);
  }

  @Get()
  list(@Query() query: FaqListQueryDto): Promise<FaqListResult> {
    return this.faqService.list({
      page: query.page ?? 1,
      pageSize: query.pageSize ?? 20,
      status: query.status,
      keyword: query.keyword,
    });
  }

  @Get(':id/source')
  source(@Param('id', new ParseUUIDPipe()) id: string): Promise<FaqSourceResult> {
    return this.faqService.source(id);
  }

  @Get(':id')
  detail(@Param('id', new ParseUUIDPipe()) id: string): Promise<FaqItem> {
    return this.faqService.detail(id);
  }

  @Patch(':id')
  update(
    @Req() req: Request,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateFaqDto,
  ): Promise<FaqItem> {
    const { userId } = req.userContext;
    return this.faqService.update(id, userId, dto);
  }

  @Post(':id/review')
  review(
    @Req() req: Request,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: ReviewFaqDto,
  ): Promise<FaqItem> {
    const { userId } = req.userContext;
    return this.faqService.review(id, userId, dto);
  }

  @Delete(':id')
  async remove(@Param('id', new ParseUUIDPipe()) id: string): Promise<{ success: true }> {
    await this.faqService.remove(id);
    return { success: true };
  }
}
