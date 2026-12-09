import {
  Body,
  Controller,
  Delete,
  Get,
  HttpException,
  Logger,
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
  AnalyzeDocDto,
  BoardLibraryQueryDto,
  CreateDocDto,
  CreateRecordDto,
  DocListQueryDto,
  ImportDocsDto,
  RecordListQueryDto,
  UpdateDocDto,
} from './dto/presales.dto';
import {
  ApproveLinkCandidateDto,
  LinkCandidateListQueryDto,
} from './dto/link-candidate.dto';
import type {
  ImportDocFailure,
  ImportDocsResult,
  ImportedDocSummary,
} from '@shared/api.interface';
import { DocAnalyzerService } from './doc-analyzer.service';
import { BoardLibraryService } from './board-library.service';
import { LinkCandidateService } from './link-candidate.service';
import { PresalesDocService } from './presales-doc.service';
import { PresalesRecordService } from './presales-record.service';

@Controller('api/presales')
export class PresalesController {
  private readonly logger = new Logger(PresalesController.name);

  constructor(
    private readonly docService: PresalesDocService,
    private readonly recordService: PresalesRecordService,
    private readonly docAnalyzer: DocAnalyzerService,
    private readonly boardLibrary: BoardLibraryService,
    private readonly linkCandidateService: LinkCandidateService,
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
  @Post('docs/analyze')
  analyzeDoc(@Body() dto: AnalyzeDocDto) {
    return this.docAnalyzer.analyze(dto.files);
  }

  @NeedLogin()
  @Post('docs/import')
  async importDocs(
    @Req() req: Request,
    @Body() dto: ImportDocsDto,
  ): Promise<ImportDocsResult> {
    const imported: ImportedDocSummary[] = [];
    const failed: ImportDocFailure[] = [];

    for (const file of dto.files) {
      try {
        const analyzed = await this.docAnalyzer.analyze([file]);
        const doc = await this.docService.create(
          {
            name: analyzed.name || file.fileName,
            model: analyzed.model,
            category: analyzed.category,
            summary: analyzed.summary,
            highlights: analyzed.highlights,
            specs: analyzed.specs,
            scenarios: analyzed.scenarios,
            faq: analyzed.faq,
            tags: analyzed.tags,
            status: 'draft',
          },
          req.userContext.userId,
        );
        imported.push({
          id: doc.id,
          name: doc.name,
          model: doc.model,
          category: doc.category,
          sourceFile: file.fileName,
        });
      } catch (error) {
        const message =
          error instanceof HttpException
            ? error.message
            : error instanceof Error
              ? error.message
              : String(error);
        this.logger.warn(
          `import doc failed file=${file.fileName}: ${message}`,
        );
        failed.push({ fileName: file.fileName, message });
      }
    }

    return { imported, failed };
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
    return this.docService.buildAiContext(dto.question, dto.docIds, dto.mode);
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

  @Get('board-library')
  listBoardFiles(@Query() query: BoardLibraryQueryDto) {
    return this.boardLibrary.list(query);
  }

  @NeedLogin()
  @Post('board-library/sync')
  syncBoardFiles() {
    return this.boardLibrary.sync();
  }

  @Get('link-candidates/summary')
  linkCandidateSummary() {
    return this.linkCandidateService.summary();
  }

  @Get('link-candidates')
  listLinkCandidates(@Query() query: LinkCandidateListQueryDto) {
    return this.linkCandidateService.list(query);
  }

  @NeedLogin()
  @Post('link-candidates/:id/approve')
  approveLinkCandidate(
    @Req() req: Request,
    @Param('id') id: string,
    @Body() dto: ApproveLinkCandidateDto,
  ) {
    return this.linkCandidateService.approve(
      id,
      dto,
      req.userContext.userId,
    );
  }

  @NeedLogin()
  @Post('link-candidates/:id/reject')
  rejectLinkCandidate(@Req() req: Request, @Param('id') id: string) {
    return this.linkCandidateService.reject(id, req.userContext.userId);
  }
}
