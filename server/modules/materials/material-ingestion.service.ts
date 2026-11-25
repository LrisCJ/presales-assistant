import { BadRequestException, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { DRIZZLE_DATABASE, type PostgresJsDatabase } from '@lark-apaas/fullstack-nestjs-core';
import { eq } from 'drizzle-orm';

import type { CreateFileMaterialRequest, FileType, Material } from '@shared/api.interface';
import { chunks, materials } from '@server/database/schema';
import { ChunkingService } from '../rag/chunking.service';
import { buildIndexText } from '../rag/text-segmenter';
import { DocumentParserService } from '../rag/document-parser.service';
import { GitHubReaderService } from '../rag/github-reader.service';
import { assertFetchableUrl } from '../rag/link-extractor';
import { segmentForIndex } from '../rag/text-segmenter';
import { WebReaderService } from '../rag/web-reader.service';
import { toMaterial, toRecord, readMetaString, type MaterialRow } from './material-mapper';

const MAX_FILE_SIZE = 20 * 1024 * 1024;

/** 插件与 SDK 的错误有时不是 Error 实例，message 也可能是对象 */
function extractErrorMessage(error: unknown): string {
  if (error instanceof Error && typeof error.message === 'string') {
    return error.message;
  }
  if (error && typeof error === 'object') {
    const { message } = error as { message?: unknown };
    if (typeof message === 'string' && message) return message;
    const { error: nested } = error as { error?: unknown };
    if (typeof nested === 'string' && nested) return nested;
    try {
      return JSON.stringify(error).slice(0, 500);
    } catch {
      return '未知错误';
    }
  }
  return String(error);
}

const EXTENSION_TO_FILE_TYPE: Record<string, FileType> = {
  pdf: 'pdf',
  doc: 'docx',
  docx: 'docx',
  xls: 'xlsx',
  xlsx: 'xlsx',
  ppt: 'pptx',
  pptx: 'pptx',
  md: 'md',
  markdown: 'md',
  txt: 'txt',
  csv: 'csv',
};

interface ParsedContent {
  text: string;
  title: string | null;
}

@Injectable()
export class MaterialIngestionService {
  private readonly logger = new Logger(MaterialIngestionService.name);

  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
    private readonly documentParser: DocumentParserService,
    private readonly webReader: WebReaderService,
    private readonly gitHubReader: GitHubReaderService,
    private readonly chunkingService: ChunkingService,
  ) {}

  async ingestFile(input: CreateFileMaterialRequest): Promise<Material> {
    const fileType = this.detectFileType(input.fileName);
    if (fileType === 'unknown') {
      throw new BadRequestException('暂不支持该文件格式，请上传 PDF、Word、Excel、PPT、Markdown、TXT 或 CSV 文件');
    }
    if (input.fileSize != null && input.fileSize > MAX_FILE_SIZE) {
      throw new BadRequestException('文件大小不能超过 20MB');
    }
    if (!input.filePath) {
      throw new BadRequestException('缺少文件存储路径，请重新上传');
    }

    const title = (input.title?.trim() || input.fileName.replace(/\.[^.]+$/, '')).slice(0, 500);
    const materialId = await this.createMaterial({
      title,
      sourceType: 'file',
      sourceUrl: null,
      fileStorageUrl: input.downloadUrl,
      fileType,
      tags: input.tags ?? [],
      metadata: {
        filePath: input.filePath,
        bucketId: input.bucketId,
        fileSize: input.fileSize ?? 0,
        fileName: input.fileName,
      },
    });

    return this.runIngestion(materialId, async (): Promise<ParsedContent> => {
      const text = await this.documentParser.parse({
        filePath: input.filePath,
        bucketId: input.bucketId,
        downloadUrl: input.downloadUrl,
        fileType,
      });
      return { text, title: null };
    });
  }

  async ingestWebLink(url: string, title?: string, tags: string[] = []): Promise<Material> {
    assertFetchableUrl(url);
    const materialId = await this.createMaterial({
      title: (title?.trim() || url).slice(0, 500),
      sourceType: 'web_link',
      sourceUrl: url,
      fileStorageUrl: null,
      fileType: 'md',
      tags,
      metadata: {},
    });

    return this.runIngestion(materialId, async (): Promise<ParsedContent> => {
      const result = await this.webReader.read(url, title);
      return { text: result.text, title: result.title };
    });
  }

  async ingestGitHub(url: string, title?: string, tags: string[] = []): Promise<Material> {
    assertFetchableUrl(url);
    const parsed = this.gitHubReader.parseRepo(url);
    const materialId = await this.createMaterial({
      title: (title?.trim() || `${parsed.owner}/${parsed.repo}`).slice(0, 500),
      sourceType: 'github_repo',
      sourceUrl: url,
      fileStorageUrl: null,
      fileType: 'md',
      tags,
      metadata: { owner: parsed.owner, repo: parsed.repo },
    });

    return this.runIngestion(materialId, async (): Promise<ParsedContent> => {
      const result = await this.gitHubReader.read(url, title);
      return { text: result.text, title: result.title };
    });
  }

  async reprocess(id: string): Promise<Material> {
    const rows = await this.db.select().from(materials).where(eq(materials.id, id)).limit(1);
    const row = rows[0];
    if (!row) {
      throw new NotFoundException('材料不存在');
    }

    await this.db.delete(chunks).where(eq(chunks.materialId, id));
    await this.db
      .update(materials)
      .set({ chunkCount: 0, charCount: 0, errorMessage: null, updatedAt: new Date() })
      .where(eq(materials.id, id));

    return this.runIngestion(id, () => this.resolveSourceContent(row));
  }

  private async runIngestion(
    materialId: string,
    resolveContent: () => Promise<ParsedContent>,
  ): Promise<Material> {
    try {
      await this.updateStatus(materialId, 'processing', null);

      const parsed = await resolveContent();
      const text = parsed.text.replace(/\r\n/g, '\n').trim();
      if (!text) {
        throw new Error('未从该材料中提取到可用文本');
      }

      const chunksData = this.chunkingService.chunk(text);
      await this.writeChunks(materialId, chunksData);
      await this.updateStats(materialId, chunksData.length, text.length);

      if (parsed.title) {
        await this.db
          .update(materials)
          .set({ title: parsed.title.slice(0, 500), updatedAt: new Date() })
          .where(eq(materials.id, materialId));
      }

      await this.updateStatus(materialId, 'ready', null);
      this.logger.log(`material ingested: ${materialId} chunks=${chunksData.length} chars=${text.length}`);
    } catch (error) {
      const message = extractErrorMessage(error);
      this.logger.error(
        `material ingestion failed: ${materialId} reason=${message}`,
        error instanceof Error ? error.stack : undefined,
      );
      await this.updateStatus(materialId, 'failed', message.slice(0, 1000));
    }

    return this.getMaterialOrThrow(materialId);
  }

  private async resolveSourceContent(row: MaterialRow): Promise<ParsedContent> {
    const metadata = toRecord(row.metadata);

    if (row.sourceType === 'file') {
      const filePath = readMetaString(metadata, 'filePath');
      if (!filePath) {
        throw new BadRequestException('原始文件已不可用，请重新上传该材料');
      }
      const text = await this.documentParser.parse({
        filePath,
        bucketId: readMetaString(metadata, 'bucketId') || null,
        downloadUrl: row.fileStorageUrl,
        fileType: this.detectFileType(readMetaString(metadata, 'fileName') || row.title),
      });
      return { text, title: null };
    }

    if (row.sourceType === 'web_link' && row.sourceUrl) {
      const result = await this.webReader.read(row.sourceUrl, row.title);
      return { text: result.text, title: null };
    }

    if (row.sourceType === 'github_repo' && row.sourceUrl) {
      const result = await this.gitHubReader.read(row.sourceUrl, row.title);
      return { text: result.text, title: null };
    }

    throw new BadRequestException('该来源类型的材料暂不支持重新处理');
  }

  private detectFileType(fileName: string): FileType {
    const ext = fileName.split('.').pop()?.toLowerCase() ?? '';
    return EXTENSION_TO_FILE_TYPE[ext] ?? 'unknown';
  }

  private async createMaterial(params: {
    title: string;
    sourceType: 'file' | 'web_link' | 'github_repo';
    sourceUrl: string | null;
    fileStorageUrl: string | null;
    fileType: FileType;
    tags: string[];
    metadata: Record<string, unknown>;
  }): Promise<string> {
    const inserted = await this.db
      .insert(materials)
      .values({
        title: params.title,
        sourceType: params.sourceType,
        sourceUrl: params.sourceUrl,
        fileStorageUrl: params.fileStorageUrl,
        fileType: params.fileType,
        status: 'pending',
        tags: params.tags,
        metadata: params.metadata,
      })
      .returning({ id: materials.id });

    const row = inserted[0];
    if (!row) {
      throw new Error('创建材料记录失败');
    }
    return row.id;
  }

  private async updateStatus(
    id: string,
    status: 'pending' | 'processing' | 'ready' | 'failed',
    errorMessage: string | null,
  ): Promise<void> {
    await this.db
      .update(materials)
      .set({ status, errorMessage, updatedAt: new Date() })
      .where(eq(materials.id, id));
  }

  private async updateStats(id: string, chunkCount: number, charCount: number): Promise<void> {
    await this.db
      .update(materials)
      .set({ chunkCount, charCount, updatedAt: new Date() })
      .where(eq(materials.id, id));
  }

  private async writeChunks(
    materialId: string,
    items: Array<{
      content: string;
      chunkIndex: number;
      sectionTitle: string | null;
      pageNumber: number | null;
      tokenCount: number;
      granularity: string;
    }>,
  ): Promise<void> {
    if (items.length === 0) return;

    await this.db.insert(chunks).values(
      items.map((item) => ({
        materialId,
        chunkIndex: item.chunkIndex,
        content: item.content,
        contentSeg: buildIndexText(item.content),
        tokenCount: item.tokenCount,
        sectionTitle: item.sectionTitle,
        pageNumber: item.pageNumber,
        metadata: { granularity: item.granularity },
      })),
    );
  }

  private async getMaterialOrThrow(id: string): Promise<Material> {
    const rows = await this.db.select().from(materials).where(eq(materials.id, id)).limit(1);
    const row = rows[0];
    if (!row) {
      throw new NotFoundException('材料不存在');
    }
    return toMaterial(row);
  }
}
