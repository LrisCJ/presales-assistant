import { Body, Controller, Delete, Get, Post, Query } from '@nestjs/common';
import { NeedLogin } from '@lark-apaas/fullstack-nestjs-core';

import type { PageDetail, PageListResult } from '@shared/api.interface';
import { PageIndexService } from './page-index.service';
import { PageDetailQueryDto, PageListQueryDto, UpsertPageDto } from './pages.dto';

@Controller('api/pages')
@NeedLogin()
export class PagesController {
  constructor(private readonly pageIndexService: PageIndexService) {}

  @Post()
  upsert(@Body() dto: UpsertPageDto): Promise<PageDetail> {
    return this.pageIndexService.upsertFromUrl(dto.url, {
      enabled: dto.enabled,
      refresh: dto.refresh,
    });
  }

  @Get()
  list(@Query() query: PageListQueryDto): Promise<PageListResult> {
    return this.pageIndexService.list({
      page: query.page ?? 1,
      pageSize: query.pageSize ?? 20,
      keyword: query.keyword,
      domain: query.domain,
      enabled: query.enabled,
    });
  }

  @Get('detail')
  detail(@Query() query: PageDetailQueryDto): Promise<PageDetail> {
    return this.pageIndexService.detail(query.url);
  }

  @Delete()
  async remove(@Query() query: PageDetailQueryDto): Promise<{ success: true }> {
    await this.pageIndexService.remove(query.url);
    return { success: true };
  }
}
