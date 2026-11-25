import { Body, Controller, Get, Post, Query, Req } from '@nestjs/common';
import { NeedLogin } from '@lark-apaas/fullstack-nestjs-core';
import type { Request } from 'express';

import type {
  ImportModelRelationsResponse,
  ModelRelationListResponse,
  ReviewModelRelationsResponse,
} from '@shared/api.interface';
import {
  ImportModelRelationsDto,
  ModelRelationListQueryDto,
  ReviewModelRelationsDto,
} from './model-relations.dto';
import { ModelRelationsService } from './model-relations.service';

@Controller('api/models')
@NeedLogin()
export class ModelsController {
  constructor(private readonly relationsService: ModelRelationsService) {}

  @Post('relations/import')
  import(@Body() dto: ImportModelRelationsDto): Promise<ImportModelRelationsResponse> {
    return this.relationsService.importRelations(dto);
  }

  @Get('relations')
  list(@Query() query: ModelRelationListQueryDto): Promise<ModelRelationListResponse> {
    return this.relationsService.list({
      page: query.page ?? 1,
      pageSize: query.pageSize ?? 20,
      status: query.status,
      keyword: query.keyword?.trim() || undefined,
    });
  }

  @Post('relations/review')
  review(
    @Req() req: Request,
    @Body() dto: ReviewModelRelationsDto,
  ): Promise<ReviewModelRelationsResponse> {
    const { userId } = req.userContext;
    return this.relationsService.review(userId, dto);
  }
}
