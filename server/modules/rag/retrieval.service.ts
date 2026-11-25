import { Inject, Injectable, Logger } from '@nestjs/common';
import { DRIZZLE_DATABASE, type PostgresJsDatabase } from '@lark-apaas/fullstack-nestjs-core';
import { and, eq, gte, lte, or, sql, type SQL } from 'drizzle-orm';

import { isChunkGranularity, type ChunkGranularity } from '@shared/api.interface';
import { chunks } from '@server/database/schema';
import {
  buildQueryTerms,
  buildTsQuery,
  extractIdentifiers,
  type QueryTerm,
} from './text-segmenter';

export interface RetrievalResult {
  chunkId: string;
  materialId: string;
  materialTitle: string;
  chunkIndex: number;
  content: string;
  sectionTitle: string | null;
  pageNumber: number | null;
  granularity: ChunkGranularity;
  rawRank: number;
  score: number;
  /** 内容包含问题里的型号 / SKU，排序优先于泛化章节 */
  hasIdentifier: boolean;
  truncated?: boolean;
  /** 原始型号标识：该笔记是型号继承回退召回的 */
  inheritedFor?: string;
  /** 提供规格的同平台型号全名 */
  inheritedFromModel?: string;
  /** 同平台型号的详情页链接 */
  inheritedSourceUrl?: string;
}

interface RetrievalRow extends Record<string, unknown> {
  chunkId: string;
  materialId: string;
  materialTitle: string;
  chunkIndex: number;
  content: string;
  contentSeg: string;
  sectionTitle: string | null;
  pageNumber: number | null;
  metadata: unknown;
  rawRank: number;
  /** 仅向量召回行携带：1 - 余弦距离 */
  vecScore?: number;
}

interface ContextRow {
  materialId: string;
  chunkIndex: number;
  content: string;
  sectionTitle: string | null;
}

function expandRadius(granularity: ChunkGranularity): number {
  return granularity === 'legacy' ? LEGACY_EXPAND_RADIUS : SECTION_EXPAND_RADIUS;
}

const IDENTIFIER_LIMIT = 12;
/** 键值化索引中命中「字段名：值」的加分，用于区分结构化字段证据与泛化文本 */
const FIELD_HIT_BONUS = 0.12;
const FIELD_HIT_LIMIT = 3;
/** 命中聚集窗口：问题词集中在该跨度内说明这一段才是答案所在 */
const DENSITY_WINDOW = 1200;
/** 历史小块召回时向两侧扩展的块数，用于把碎片还原成完整段落 */
const LEGACY_EXPAND_RADIUS = 2;
const LEGACY_MERGED_MAX_CHARS = 6000;
/** 整章/整篇被单元上限切开的相邻片，命中时一并带上，避免答案落在未命中的片里 */
const SECTION_EXPAND_RADIUS = 1;
const SECTION_MERGED_MAX_CHARS = 24000;
/** 基础分：任何召回到的行都有一个下限，覆盖率与命中聚集度在其上叠加 */
const BASE_SCORE = 0.3;
/** 词法相关度上限，归一化到 0~1 时作为除数 */
const LEXICAL_MAX = 0.95;
/** 向量召回条数上限与余弦距离阈值（距离越大越不相关） */
const VECTOR_LIMIT = 30;
const VECTOR_MAX_DISTANCE = 0.5;
/** 融合权重：词法 0.45 / 向量 0.35 / 结构 0.20 */
const LEXICAL_WEIGHT = 0.45;
const VECTOR_WEIGHT = 0.35;
const STRUCTURAL_WEIGHT = 0.2;
/** 向量尚未就绪（embedding 全 NULL）时的退化权重，不得报错 */
const FALLBACK_LEXICAL_WEIGHT = 0.8;
const FALLBACK_STRUCTURAL_WEIGHT = 0.2;
/** 结构分内部：章节标题命中问题词 0.6，命中聚集度 0.4 */
const STRUCTURAL_TITLE_WEIGHT = 0.6;
const STRUCTURAL_DENSITY_WEIGHT = 0.4;

function readGranularity(metadata: unknown): ChunkGranularity {
  if (typeof metadata !== 'object' || metadata === null) return 'legacy';
  const value = (metadata as Record<string, unknown>).granularity;
  if (typeof value !== 'string' || !isChunkGranularity(value)) return 'legacy';
  return value;
}

@Injectable()
export class RetrievalService {
  private readonly logger = new Logger(RetrievalService.name);

  constructor(@Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase) {}

  async retrieve(question: string, limit = 8): Promise<RetrievalResult[]> {
    const terms = buildQueryTerms(question);
    const identifiers = extractIdentifiers(question);

    const [identifierRows, ftsRows, vectorMatch] = await Promise.all([
      this.matchIdentifiers(identifiers),
      this.matchFullText(question, limit),
      this.matchVector(question),
    ]);

    // 向量结果为空说明 embedding 尚未就绪（存量多为 NULL），此时退化为纯词法 + 结构分
    const vectorReady = vectorMatch.rows.length > 0;
    const merged = new Map<string, RetrievalResult>();
    const consider = (row: RetrievalRow): void => {
      const vecScore = vectorMatch.scores.get(row.chunkId) ?? 0;
      const candidate = this.toResult(row, terms, vecScore, vectorReady);
      const previous = merged.get(candidate.chunkId);
      if (!previous || candidate.score > previous.score) {
        merged.set(candidate.chunkId, candidate);
      }
    };

    for (const row of identifierRows) consider(row);
    for (const row of vectorMatch.rows) consider(row);
    for (const row of ftsRows) consider(row);

    const identifierKeys = identifiers.map((value: string) => value.toLowerCase());
    const markIdentifier = (item: RetrievalResult): RetrievalResult => ({
      ...item,
      hasIdentifier:
        identifierKeys.length > 0 &&
        identifierKeys.some((key: string) => item.content.toLowerCase().includes(key)),
    });

    const marked = Array.from(merged.values()).map(markIdentifier);
    const expanded = (await this.expandContext(marked)).map(markIdentifier);
    const sorted = expanded.sort((a: RetrievalResult, b: RetrievalResult) => {
      const flagDiff = Number(b.hasIdentifier) - Number(a.hasIdentifier);
      return flagDiff !== 0 ? flagDiff : b.score - a.score;
    });
    return this.dedupeContext(sorted);
  }

  private async matchIdentifiers(identifiers: string[]): Promise<RetrievalRow[]> {
    if (identifiers.length === 0) return [];

    const conditions = identifiers.map(
      (identifier: string) => sql`c.content ILIKE ${`%${identifier}%`}`,
    );

    try {
      return await this.db.execute<RetrievalRow>(sql`
        SELECT
          c.id AS "chunkId",
          c.material_id AS "materialId",
          m.title AS "materialTitle",
          c.chunk_index AS "chunkIndex",
          c.content AS "content",
          c.content_seg AS "contentSeg",
          c.section_title AS "sectionTitle",
          c.page_number AS "pageNumber",
          c.metadata AS "metadata",
          1::float8 AS "rawRank"
        FROM chunks c
        JOIN materials m ON m.id = c.material_id
        WHERE m.status = 'ready'
          AND (${sql.join(conditions, sql` OR `)})
        ORDER BY c.material_id, c.chunk_index
        LIMIT ${IDENTIFIER_LIMIT}
      `);
    } catch (error) {
      this.logger.warn(
        `identifier match failed: ${identifiers.join(',')}`,
        error instanceof Error ? error.message : String(error),
      );
      return [];
    }
  }

  /**
   * 向量相似召回：问题侧调用 rds_ai.ai_embed，与 chunks.embedding 做余弦距离比较。
   * 平台只要 embedding 未就绪就整体视为空，由上层退化为词法检索，不抛异常。
   */
  private async matchVector(
    question: string,
    limit = VECTOR_LIMIT,
  ): Promise<{ rows: RetrievalRow[]; scores: Map<string, number> }> {
    const empty: { rows: RetrievalRow[]; scores: Map<string, number> } = {
      rows: [],
      scores: new Map<string, number>(),
    };
    if (question.trim().length === 0) return empty;

    try {
      const rows: RetrievalRow[] = await this.db.execute<RetrievalRow>(sql`
        SELECT
          c.id AS "chunkId",
          c.material_id AS "materialId",
          coalesce(m.title, '') AS "materialTitle",
          c.chunk_index AS "chunkIndex",
          c.content AS "content",
          c.content_seg AS "contentSeg",
          c.section_title AS "sectionTitle",
          c.page_number AS "pageNumber",
          c.metadata AS "metadata",
          1 - (c.embedding <=> q.emb) AS "vecScore",
          1::float8 AS "rawRank"
        FROM chunks c
        LEFT JOIN materials m ON m.id = c.material_id
        CROSS JOIN (SELECT rds_ai.ai_embed(${question})::vector AS emb) q
        WHERE c.embedding IS NOT NULL
          AND (c.embedding <=> q.emb) < ${VECTOR_MAX_DISTANCE}
        ORDER BY c.embedding <=> q.emb
        LIMIT ${limit}
      `);

      const scores = new Map<string, number>();
      for (const row of rows) {
        const value = Number(row.vecScore ?? 0);
        scores.set(row.chunkId, Number.isFinite(value) ? value : 0);
      }
      return { rows, scores };
    } catch (error) {
      this.logger.warn(
        'vector match failed, fallback to lexical retrieval',
        error instanceof Error ? error.message : String(error),
      );
      return empty;
    }
  }

  private async matchFullText(question: string, limit: number): Promise<RetrievalRow[]> {
    const tsQuery = buildTsQuery(question);
    if (!tsQuery) return [];

    return this.db.execute<RetrievalRow>(sql`
      SELECT
        c.id AS "chunkId",
        c.material_id AS "materialId",
        m.title AS "materialTitle",
        c.chunk_index AS "chunkIndex",
        c.content AS "content",
        c.content_seg AS "contentSeg",
        c.section_title AS "sectionTitle",
        c.page_number AS "pageNumber",
        c.metadata AS "metadata",
        ts_rank(
          to_tsvector('simple', c.content_seg),
          to_tsquery('simple', ${tsQuery})
        ) AS "rawRank"
      FROM chunks c
      JOIN materials m ON m.id = c.material_id
      WHERE m.status = 'ready'
        AND to_tsvector('simple', c.content_seg) @@ to_tsquery('simple', ${tsQuery})
      ORDER BY "rawRank" DESC
      LIMIT ${limit}
    `);
  }

  /**
   * 命中后把同文档相邻单元一并取回：历史小块把碎片还原成段落，
   * 整章/整篇则补齐被单元上限切开的相邻片，保证答案所在的上下文完整。
   */
  private async expandContext(results: RetrievalResult[]): Promise<RetrievalResult[]> {
    if (results.length === 0) return results;

    const ranges: SQL[] = results.map((item: RetrievalResult) => {
      const radius = expandRadius(item.granularity);
      return and(
        eq(chunks.materialId, item.materialId),
        gte(chunks.chunkIndex, item.chunkIndex - radius),
        lte(chunks.chunkIndex, item.chunkIndex + radius),
      ) as SQL;
    });

    let rows: ContextRow[] = [];
    try {
      rows = await this.db
        .select({
          materialId: chunks.materialId,
          chunkIndex: chunks.chunkIndex,
          content: chunks.content,
          sectionTitle: chunks.sectionTitle,
        })
        .from(chunks)
        .where(or(...ranges));
    } catch (error) {
      this.logger.warn(
        'chunk context expansion failed',
        error instanceof Error ? error.message : String(error),
      );
      return results;
    }

    const byMaterial = new Map<string, ContextRow[]>();
    for (const row of rows) {
      const bucket = byMaterial.get(row.materialId) ?? [];
      bucket.push(row);
      byMaterial.set(row.materialId, bucket);
    }

    return results.map((result: RetrievalResult) => {
      const radius = expandRadius(result.granularity);
      const siblings = byMaterial.get(result.materialId) ?? [];
      const from = result.chunkIndex - radius;
      const to = result.chunkIndex + radius;
      const picked = siblings
        .filter((row: ContextRow) => row.chunkIndex >= from && row.chunkIndex <= to)
        .sort((a: ContextRow, b: ContextRow) => a.chunkIndex - b.chunkIndex);

      if (picked.length <= 1) return result;

      const maxChars =
        result.granularity === 'legacy' ? LEGACY_MERGED_MAX_CHARS : SECTION_MERGED_MAX_CHARS;
      const content = picked
        .map((row: ContextRow) => row.content.trim())
        .filter((text: string) => text.length > 0)
        .join('\n\n')
        .slice(0, maxChars);

      const sectionTitle =
        picked.find((row: ContextRow) => row.sectionTitle)?.sectionTitle ??
        result.sectionTitle;

      return { ...result, content, sectionTitle };
    });
  }

  /** 扩展后同一材料可能有多条结果覆盖相同块区间，只保留分数最高的一条 */
  private dedupeContext(results: RetrievalResult[]): RetrievalResult[] {
    const kept = new Map<string, RetrievalResult[]>();
    const output: RetrievalResult[] = [];

    for (const item of results) {
      const radius = expandRadius(item.granularity);
      const bucket = kept.get(item.materialId) ?? [];
      const overlaps = bucket.some(
        (previous: RetrievalResult) =>
          Math.abs(previous.chunkIndex - item.chunkIndex) <= radius * 2,
      );
      if (overlaps) continue;

      bucket.push(item);
      kept.set(item.materialId, bucket);
      output.push(item);
    }

    return output;
  }

  /**
   * 词法相关度 + 向量相似 + 结构分做规则 rerank，score 承载融合后的最终分。
   * 向量结果为空时退化为 0.8 * lexNorm + 0.2 * structural，保证词法结果照常返回。
   */
  private toResult(
    row: RetrievalRow,
    terms: QueryTerm[],
    vecScore: number,
    vectorReady: boolean,
  ): RetrievalResult {
    const content = row.content.toLowerCase();
    const matched = terms.filter((term: QueryTerm) =>
      term.variants.some((variant: string) => content.includes(variant.toLowerCase())),
    ).length;
    const coverage = terms.length > 0 ? matched / terms.length : 0;
    const density = this.windowDensity(content, terms);

    const indexText = row.contentSeg.toLowerCase();
    const fieldHits = Math.min(
      FIELD_HIT_LIMIT,
      terms.filter((term: QueryTerm) =>
        term.variants.some((variant: string) =>
          this.hasFieldHit(indexText, variant.toLowerCase()),
        ),
      ).length,
    );

    const relevance = Math.min(
      LEXICAL_MAX,
      BASE_SCORE + coverage * 0.5 + density * 0.2 + fieldHits * FIELD_HIT_BONUS,
    );
    const lexNorm = Math.min(1, relevance / LEXICAL_MAX);
    const titleHit = this.titleHits(row.sectionTitle, terms) ? 1 : 0;
    const structural =
      STRUCTURAL_TITLE_WEIGHT * titleHit + STRUCTURAL_DENSITY_WEIGHT * density;
    const finalScore = vectorReady
      ? LEXICAL_WEIGHT * lexNorm + VECTOR_WEIGHT * vecScore + STRUCTURAL_WEIGHT * structural
      : FALLBACK_LEXICAL_WEIGHT * lexNorm + FALLBACK_STRUCTURAL_WEIGHT * structural;

    return {
      chunkId: row.chunkId,
      materialId: row.materialId,
      materialTitle: row.materialTitle,
      chunkIndex: Number(row.chunkIndex),
      content: row.content,
      sectionTitle: row.sectionTitle ?? null,
      pageNumber: row.pageNumber === null ? null : Number(row.pageNumber),
      granularity: readGranularity(row.metadata),
      rawRank: Number(row.rawRank),
      hasIdentifier: false,
      score: Number(finalScore.toFixed(4)),
    };
  }

  /** 章节标题命中问题词：整章检索时标题命中是强结构信号 */
  private titleHits(sectionTitle: string | null, terms: QueryTerm[]): boolean {
    if (!sectionTitle) return false;
    const title = sectionTitle.toLowerCase();
    return terms.some((term: QueryTerm) =>
      term.variants.some((variant: string) =>
        title.includes(variant.toLowerCase()),
      ),
    );
  }

  /**
   * 命中聚集度：能覆盖最多不同问题词的最小窗口占全部问题词的比例。
   * 整章检索时用它区分「整篇到处都提到这些词」与「这一段才是答案」。
   */
  private windowDensity(content: string, terms: QueryTerm[]): number {
    if (terms.length === 0) return 0;

    const positions: number[] = [];
    for (const term of terms) {
      let best = -1;
      for (const variant of term.variants) {
        const index = content.indexOf(variant.toLowerCase());
        if (index >= 0 && (best < 0 || index < best)) best = index;
      }
      if (best >= 0) positions.push(best);
    }

    if (positions.length === 0) return 0;
    if (positions.length === 1) return 0.3;

    positions.sort((a: number, b: number) => a - b);
    let bestCount = 1;
    let left = 0;
    for (let right = 0; right < positions.length; right += 1) {
      while (positions[right] - positions[left] > DENSITY_WINDOW) left += 1;
      bestCount = Math.max(bestCount, right - left + 1);
    }

    return Math.min(1, bestCount / terms.length);
  }

  /** 字段名命中：变体后 6 个字符内出现冒号，对应键值化索引里的「字段：值」 */
  private hasFieldHit(content: string, variant: string): boolean {
    if (!variant) return false;

    let index = content.indexOf(variant);
    while (index >= 0) {
      const rest = content.slice(index + variant.length, index + variant.length + 8);
      const fullWidth = rest.indexOf('：');
      const halfWidth = rest.indexOf(':');
      if ((fullWidth >= 0 && fullWidth <= 6) || (halfWidth >= 0 && halfWidth <= 6)) {
        return true;
      }
      index = content.indexOf(variant, index + variant.length);
    }

    return false;
  }
}
