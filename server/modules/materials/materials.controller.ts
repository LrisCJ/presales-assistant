import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpException,
  Logger,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { NeedLogin, FileService } from '@lark-apaas/fullstack-nestjs-core';

import type {
  ChunkListResult,
  EmbeddingProgress,
  EmbeddingRunResult,
  ImportMaterialFailure,
  ImportMaterialItem,
  ImportMaterialsManifestResult,
  ImportMaterialsResult,
  ImportedMaterialSummary,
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
  ImportMaterialsDto,
  ImportMaterialsManifestDto,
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
  private readonly logger = new Logger(MaterialsController.name);

  constructor(
    private readonly materialsService: MaterialsService,
    private readonly ingestionService: MaterialIngestionService,
    private readonly fileService: FileService,
  ) {}

  @Post('import-manifest')
  async importManifest(
    @Body() dto: ImportMaterialsManifestDto,
  ): Promise<ImportMaterialsManifestResult> {
    const { content } = await this.fileService.download(dto.manifestPath);
    const text = await content.text();

    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      throw new BadRequestException('清单文件不是合法的 JSON');
    }
    if (!Array.isArray(parsed)) {
      throw new BadRequestException('清单文件应为数组');
    }

    const items = parsed as ImportMaterialItem[];
    const offset = dto.offset ?? 0;
    const limit = dto.limit ?? 30;
    const slice = items.slice(offset, offset + limit);
    const imported: ImportedMaterialSummary[] = [];
    const failed: ImportMaterialFailure[] = [];

    for (const item of slice) {
      try {
        const material = await this.ingestionService.ingestFile({
          fileName: item.fileName,
          bucketId: item.bucketId || dto.bucketId,
          filePath: item.filePath,
          downloadUrl: item.downloadUrl,
          title: item.title,
          tags: item.tags ?? [],
        });
        this.materialsService.scheduleEmbedding(material.id);
        imported.push({
          id: material.id,
          title: material.title,
          status: material.status,
        });
      } catch (error) {
        const message =
          error instanceof HttpException
            ? error.message
            : error instanceof Error
              ? error.message
              : String(error);
        this.logger.warn(
          `import material failed file=${item.fileName}: ${message}`,
        );
        failed.push({ fileName: item.fileName, message });
      }
    }

    return {
      imported,
      failed,
      nextOffset: offset + slice.length,
      total: items.length,
    };
  }

  @Post('import-batch')
  async importBatch(
    @Body() dto: ImportMaterialsDto,
  ): Promise<ImportMaterialsResult> {
    const imported: ImportedMaterialSummary[] = [];
    const failed: ImportMaterialFailure[] = [];

    for (const item of dto.items) {
      try {
        const material = await this.ingestionService.ingestFile({
          fileName: item.fileName,
          bucketId: item.bucketId,
          filePath: item.filePath,
          downloadUrl: item.downloadUrl,
          title: item.title,
          tags: item.tags ?? [],
        });
        this.materialsService.scheduleEmbedding(material.id);
        imported.push({
          id: material.id,
          title: material.title,
          status: material.status,
        });
      } catch (error) {
        const message =
          error instanceof HttpException
            ? error.message
            : error instanceof Error
              ? error.message
              : String(error);
        this.logger.warn(
          `import material failed file=${item.fileName}: ${message}`,
        );
        failed.push({ fileName: item.fileName, message });
      }
    }

    return { imported, failed };
  }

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
