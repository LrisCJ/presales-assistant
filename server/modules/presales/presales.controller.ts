import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { NeedLogin } from '@lark-apaas/fullstack-nestjs-core';
import type { Request } from 'express';

import {
  AiContextDto,
  CreateDocDto,
  CreateRecordDto,
  DocListQueryDto,
  RecordListQueryDto,
  UpdateDocDto,
} from './dto/presales.dto';
import { PresalesDocService } from './presales-doc.service';
import { PresalesRecordService } from './presales-record.service';

@Controller('api/presales')
export class PresalesController {
  constructor(
    private readonly docService: PresalesDocService,
    private readonly recordService: PresalesRecordService,
  ) {}

  @Get('docs')
  listDocs(@Query() query: DocListQueryDto) {
    return this.docService.list(query);
  }

  @Get('docs/:id')
  getDoc(@Param('id') id: string) {
    return this.docService.getById(id);
  }

  @NeedLogin()
  @Post('docs')
  createDoc(@Req() req: Request, @Body() dto: CreateDocDto) {
    return this.docService.create(dto, req.userContext.userId);
  }

  @NeedLogin()
  @Patch('docs/:id')
  updateDoc(
    @Req() req: Request,
    @Param('id') id: string,
    @Body() dto: UpdateDocDto,
  ) {
    return this.docService.update(id, dto, req.userContext.userId);
  }

  @NeedLogin()
  @Delete('docs/:id')
  removeDoc(@Param('id') id: string) {
    return this.docService.remove(id);
  }

  @NeedLogin()
  @Post('ai-context')
  buildAiContext(@Body() dto: AiContextDto) {
    return this.docService.buildAiContext(dto.question, dto.docIds);
  }

  @Get('records')
  listRecords(@Query() query: RecordListQueryDto) {
    return this.recordService.list(query);
  }

  @Get('records/:id')
  getRecord(@Param('id') id: string) {
    return this.recordService.getById(id);
  }

  @NeedLogin()
  @Post('records')
  createRecord(@Req() req: Request, @Body() dto: CreateRecordDto) {
    return this.recordService.create(dto, req.userContext.userId);
  }

  @NeedLogin()
  @Delete('records/:id')
  removeRecord(@Param('id') id: string) {
    return this.recordService.remove(id);
  }

  @Get('stats')
  stats() {
    return this.recordService.stats();
  }
}
