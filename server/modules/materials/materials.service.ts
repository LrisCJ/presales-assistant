import { Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { DRIZZLE_DATABASE, FileService, type PostgresJsDatabase } from '@lark-apaas/fullstack-nestjs-core';
import { and, count, desc, eq, ilike, or, type SQL } from 'drizzle-orm';

import type {
  ChunkListResult,
  Chunk,
  EmbeddingProgress,
  EmbeddingRunResult,
  Material,
  MaterialListResult,
  MaterialSourceType,
  MaterialStatus,
} from '@shared/api.interface';
import { chunks, materials } from '@server/database/schema';
import { EmbeddingService } from '@server/modules/rag/embedding.service';
import { MaterialIngestionService } from './material-ingestion.service';
import { toChunk, toMaterial, toRecord, readMetaString } from './material-mapper';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface MaterialListParams {
  page: number;
  pageSize: number;
  status?: MaterialStatus;
  sourceType?: MaterialSourceType;
  search?: string;
}

function escapeLike(keyword: string): string {
  return keyword.replace(/[\\%_]/g, (matched: string) => `\\${matched}`);
}

function assertMaterialId(id: string): void {
  if (!UUID_PATTERN.test(id)) {
    throw new NotFoundException('材料不存在');
  }
}

@Injectable()
export class MaterialsService {
  private readonly logger = new Logger(MaterialsService.name);

  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
    private readonly ingestionService: MaterialIngestionService,
    private readonly fileService: FileService,
    private readonly embeddingService: EmbeddingService,
  ) {}

  async list(params: MaterialListParams): Promise<MaterialListResult> {
    const conditions: SQL[] = [];

    if (params.status) conditions.push(eq(materials.status, params.status));
    if (params.sourceType) conditions.push(eq(materials.sourceType, params.sourceType));

    const keyword = params.search?.trim();
    if (keyword) {
      const pattern = `%${escapeLike(keyword)}%`;
      const searchCondition = or(ilike(materials.title, pattern), ilike(materials.sourceUrl, pattern));
      if (searchCondition) conditions.push(searchCondition);
    }

    const where = conditions.length > 0 ? and(...conditions) : undefined;
    const offset = (params.page - 1) * params.pageSize;

    const rows = await this.db
      .select()
      .from(materials)
      .where(where)
      .orderBy(desc(materials.createdAt))
      .limit(params.pageSize)
      .offset(offset);

    const totalRows = await this.db.select({ total: count() }).from(materials).where(where);
    const total = Number(totalRows[0]?.total ?? 0);

    return {
      items: rows.map((row: typeof materials.$inferSelect) => toMaterial(row)),
      total,
      page: params.page,
      pageSize: params.pageSize,
    };
  }

  async get(id: string): Promise<Material> {
    assertMaterialId(id);
    const rows = await this.db.select().from(materials).where(eq(materials.id, id)).limit(1);
    const row = rows[0];
    if (!row) throw new NotFoundException('材料不存在');
    return toMaterial(row);
  }

  async listChunks(
    materialId: string,
    page: number,
    pageSize: number,
  ): Promise<ChunkListResult> {
    assertMaterialId(materialId);

    const exists = await this.db
      .select({ id: materials.id })
      .from(materials)
      .where(eq(materials.id, materialId))
      .limit(1);
    if (exists.length === 0) throw new NotFoundException('材料不存在');

    const offset = (page - 1) * pageSize;
    const rows = await this.db
      .select()
      .from(chunks)
      .where(eq(chunks.materialId, materialId))
      .orderBy(chunks.chunkIndex)
      .limit(pageSize)
      .offset(offset);

    const totalRows = await this.db
      .select({ total: count() })
      .from(chunks)
      .where(eq(chunks.materialId, materialId));

    return {
      items: rows.map((row: typeof chunks.$inferSelect): Chunk => toChunk(row)),
      total: Number(totalRows[0]?.total ?? 0),
      page,
      pageSize,
    };
  }

  async remove(id: string): Promise<{ success: true }> {
    assertMaterialId(id);

    const rows = await this.db
      .select({
        id: materials.id,
        storageUrl: materials.fileStorageUrl,
        metadata: materials.metadata,
      })
      .from(materials)
      .where(eq(materials.id, id))
      .limit(1);

    const row = rows[0];
    if (!row) throw new NotFoundException('材料不存在');

    const deleted = await this.db
      .delete(materials)
      .where(eq(materials.id, id))
      .returning({ id: materials.id });
    if (deleted.length === 0) throw new NotFoundException('材料不存在');

    await this.removeStoredFile(row.metadata, row.storageUrl);
    return { success: true };
  }

  async reprocess(id: string): Promise<Material> {
    assertMaterialId(id);
    const material = await this.ingestionService.reprocess(id);
    this.scheduleEmbedding(material.id);
    return material;
  }

  /**
   * 章节 embedding 回填：失败绝不能影响导入 / 重跑响应，因此不 await、不抛出。
   */
  scheduleEmbedding(materialId: string): void {
    void this.embeddingService.embedMaterial(materialId).catch(() => undefined);
  }

  /** 手动回填入口：一次处理一批缺失 embedding 的章节，并返回剩余量 */
  async embedBackfill(): Promise<{ embedded: number; remaining: number }> {
    const embedded = await this.embeddingService.embedMissing(60);
    const remaining = await this.embeddingService.countMissing();
    return { embedded, remaining };
  }

  /** 回填进度：总数 / 已完成 / 失败登记 / 待处理 */
  async embedProgress(): Promise<EmbeddingProgress> {
    return this.embeddingService.getProgress();
  }

  /** 可靠回填：按 id 分批、失败二分分离并登记退避，内部串行跑若干轮 */
  async embedRun(options: { batchSize?: number; rounds?: number }): Promise<EmbeddingRunResult> {
    return this.embeddingService.runBatch(options);
  }

  /** 清空失败登记，让失败章节立即可重试 */
  async embedRetryFailed(): Promise<{ cleared: number }> {
    return this.embeddingService.retryFailed();
  }

  private async removeStoredFile(metadata: unknown, storageUrl: string | null): Promise<void> {
    const meta = toRecord(metadata);
    const filePath = readMetaString(meta, 'filePath');
    const bucketId = readMetaString(meta, 'bucketId');
    if (!filePath) return;

    try {
      const scoped = bucketId ? this.fileService.from(bucketId) : this.fileService;
      await scoped.remove([filePath]);
    } catch (error) {
      this.logger.warn(
        `remove stored file failed: filePath=${filePath} storageUrl=${storageUrl ?? '-'}`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }
}
