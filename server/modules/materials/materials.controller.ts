import { BadRequestException, Body, Controller, Delete, Get, Param, Post, Query } from '@nestjs/common';
import { NeedLogin } from '@lark-apaas/fullstack-nestjs-core';

import type {
  ChunkListResult,
  EmbeddingProgress,
  EmbeddingRunResult,
  Material,
  MaterialListResult,
} from '@shared/api.interface';
import { MaterialIngestionService } from './material-ingestion.service';
import {
  ChunkListQueryDto,
  CreateFileMaterialDto,
  CreateGitHubMaterialDto,
  CreateLinkMaterialDto,
  EmbedRunDto,
  MaterialListQueryDto,
} from './materials.dto';
import { MaterialsService } from './materials.service';
import { extractUrls } from '../rag/link-extractor';

function normalizeUrl(raw: string): string {
  const normalized: string = extractUrls(raw)[0] ?? raw.trim();
  if (!/^https?:\/\//i.test(normalized)) {
    throw new BadRequestException('请粘贴包含 http:// 或 https:// 的链接');
  }
  return normalized;
}

@Controller('api/materials')
@NeedLogin()
export class MaterialsController {
  constructor(
    private readonly materialsService: MaterialsService,
    private readonly ingestionService: MaterialIngestionService,
  ) {}

  @Post('upload')
  async upload(@Body() dto: CreateFileMaterialDto): Promise<Material> {
    const material = await this.ingestionService.ingestFile(dto);
    this.materialsService.scheduleEmbedding(material.id);
    return material;
  }

  @Post('link')
  async importLink(@Body() dto: CreateLinkMaterialDto): Promise<Material> {
    const material = await this.ingestionService.ingestWebLink(
      normalizeUrl(dto.url),
      dto.title,
      dto.tags,
    );
    this.materialsService.scheduleEmbedding(material.id);
    return material;
  }

  @Post('github')
  async importGitHub(@Body() dto: CreateGitHubMaterialDto): Promise<Material> {
    const material = await this.ingestionService.ingestGitHub(
      normalizeUrl(dto.url),
      dto.title,
      dto.tags,
    );
    this.materialsService.scheduleEmbedding(material.id);
    return material;
  }

  /** 手动回填缺失的章节 embedding，返回本次生成条数与剩余条数 */
  @Post('embed-backfill')
  embedBackfill(): Promise<{ embedded: number; remaining: number }> {
    return this.materialsService.embedBackfill();
  }

  /** 回填进度：done / total / failed / pending / lastError */
  @Get('embed-progress')
  embedProgress(): Promise<EmbeddingProgress> {
    return this.materialsService.embedProgress();
  }

  /** 可靠回填：按 id 分批 + 失败登记退避，一次跑若干轮 */
  @Post('embed-run')
  embedRun(@Body() dto: EmbedRunDto): Promise<EmbeddingRunResult> {
    return this.materialsService.embedRun({ batchSize: dto.batchSize, rounds: dto.rounds });
  }

  /** 清空失败登记，让失败章节立即可重试 */
  @Post('embed-retry-failed')
  embedRetryFailed(): Promise<{ cleared: number }> {
    return this.materialsService.embedRetryFailed();
  }

  @Get()
  list(@Query() query: MaterialListQueryDto): Promise<MaterialListResult> {
    return this.materialsService.list({
      page: query.page ?? 1,
      pageSize: query.pageSize ?? 20,
      status: query.status,
      sourceType: query.sourceType,
      search: query.search,
    });
  }

  @Get(':id/chunks')
  listChunks(
    @Param('id') id: string,
    @Query() query: ChunkListQueryDto,
  ): Promise<ChunkListResult> {
    return this.materialsService.listChunks(id, query.page ?? 1, query.pageSize ?? 50);
  }

  @Get(':id')
  detail(@Param('id') id: string): Promise<Material> {
    return this.materialsService.get(id);
  }

  @Post(':id/reprocess')
  reprocess(@Param('id') id: string): Promise<Material> {
    return this.materialsService.reprocess(id);
  }

  @Delete(':id')
  remove(@Param('id') id: string): Promise<{ success: true }> {
    return this.materialsService.remove(id);
  }
}
