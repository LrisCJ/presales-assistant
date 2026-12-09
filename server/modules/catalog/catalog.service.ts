import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { desc, eq, inArray, sql } from 'drizzle-orm';
import { PostgresJsDatabase } from 'drizzle-orm/postgres-js';

import { DRIZZLE_DATABASE } from '@lark-apaas/fullstack-nestjs-core';

import type {
  ApproveCatalogCandidateRequest,
  CatalogAuditResponse,
  CatalogCandidate,
  CatalogCandidateSource,
  CatalogDiffItem,
  CatalogScanResult,
  CatalogSummary,
} from '@shared/api.interface';
import {
  CATALOG_CANDIDATE_SOURCE_LABELS,
  isCatalogCandidateStatus,
} from '@shared/api.interface';
import { normalizeMatchText } from '@shared/text-match';

import {
  faqItems,
  modelRelations,
  presalesDoc,
  productMatrixModel,
  productModelCandidate,
  skuProducts,
} from '@server/database/schema';

const MAX_SCAN_DOCS = 500;
const MAX_SCAN_FAQS = 300;
const MAX_MATRIX_ROWS = 500;
const MAX_SKU_ROWS = 2000;
const MAX_DIFF_ITEMS = 60;
const MAX_SKU_ONLY_DIFFS = 15;
const MAX_CANDIDATES = 80;
const MAX_SCAN_CANDIDATES = 200;
const MAX_EXCERPT_CHARS = 240;
const MAX_NAME_CHARS = 200;
const MIN_BLURB_MATCH_CHARS = 6;

const MODEL_NAME_PATTERN =
  /(?:re|Re)[A-Za-z]+(?:[\s-]+[A-Za-z]{2,}){0,2}[\s-]+[A-Z]{1,2}\d{3,4}[A-Z]?/g;
const SKU_TOKEN_PATTERN = /\b(?:1\d{8}|[A-Z]{1,2}\d{8,10})\b/g;
const MODEL_TOKEN_PATTERN = /\b(?:J|A|X)\d{3,4}[A-Z]?\b/g;
/** 定制单 / ODM 项目不进参数对比表，不当作待补列 */
const CUSTOM_NAME_PATTERN = /定制|odm|烧录|订单|项目|代工|样机|draft|test/i;

interface SkuRow {
  sku: string;
  productName: string;
  productCategory: string;
}

interface MatrixRow {
  model: string;
  series: string | null;
  skus: string[];
  variants: Array<{ sku: string; name: string }>;
}

interface FoundModel {
  model: string;
  sku: string | null;
  productName: string | null;
  source: CatalogCandidateSource;
  sourceRefId: string | null;
  excerpt: string;
}

type CandidateRow = typeof productModelCandidate.$inferSelect;

const mapCandidate = (row: CandidateRow): CatalogCandidate => ({
  id: row.id,
  model: row.model,
  sku: row.sku,
  productName: row.productName,
  source: ((): CatalogCandidateSource => {
    const value: string = row.source;
    return value === 'matrix' || value === 'faq' ? value : 'doc';
  })(),
  sourceRefId: row.sourceRefId,
  sourceExcerpt: row.sourceExcerpt,
  hitCount: row.hitCount,
  status: isCatalogCandidateStatus(row.status) ? row.status : 'pending',
  reviewNote: row.reviewNote,
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
});

@Injectable()
export class CatalogService {
  private readonly logger = new Logger(CatalogService.name);
  private readonly allowedSources: Set<string> = new Set(
    Object.keys(CATALOG_CANDIDATE_SOURCE_LABELS),
  );

  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
  ) {}

  async audit(): Promise<CatalogAuditResponse> {
    const [skus, matrix, relationPending, candidatePending] = await Promise.all([
      this.loadSkus(),
      this.loadMatrix(),
      this.countRelationPending(),
      this.countCandidatePending(),
    ]);
    const summary: CatalogSummary = {
      skuCount: skus.length,
      matrixModelCount: matrix.length,
      relationPending,
      candidatePending,
      ...this.diffCounts(skus, matrix),
      lastScannedAt: await this.lastScannedAt(),
    };
    const [diffs, candidates] = await Promise.all([
      this.buildDiffs(skus, matrix),
      this.listPendingCandidates(),
    ]);
    return { summary, diffs, candidates };
  }

  async scan(operator: string): Promise<CatalogScanResult> {
    const skus: SkuRow[] = await this.loadSkus();
    const knownSkus: Set<string> = new Set(
      skus.map((row: SkuRow) => row.sku.trim().toUpperCase()),
    );
    const knownNames: string[] = skus.map((row: SkuRow) => row.productName);
    const knownTokens: Set<string> = this.modelTokens(knownNames.join(' '));

    const [docs, faqs, matrix] = await Promise.all([
      this.loadDocs(),
      this.loadFaqs(),
      this.loadMatrix(),
    ]);

    const found: FoundModel[] = [];
    for (const doc of docs) {
      const model: string = (doc.model ?? '').trim();
      if (!model) continue;
      if (this.isKnown(model, knownSkus, knownNames, knownTokens)) continue;
      found.push({
        model: model.slice(0, MAX_NAME_CHARS),
        sku: null,
        productName: doc.name,
        source: 'doc',
        sourceRefId: doc.id,
        excerpt: `资料《${doc.name}》的型号字段：${model}`.slice(
          0,
          MAX_EXCERPT_CHARS,
        ),
      });
    }

    for (const faq of faqs) {
      const text: string = `${faq.question}\n${faq.answer}`;
      for (const token of this.extractModelTokens(text)) {
        if (this.isKnown(token.model, knownSkus, knownNames, knownTokens)) {
          continue;
        }
        found.push({
          model: token.model.slice(0, MAX_NAME_CHARS),
          sku: token.sku,
          productName: token.model,
          source: 'faq',
          sourceRefId: faq.id,
          excerpt: token.excerpt,
        });
      }
    }

    for (const row of matrix) {
      for (const sku of row.skus) {
        if (!sku.trim() || knownSkus.has(sku.trim().toUpperCase())) continue;
        const variant = row.variants.find(
          (item) => item.sku.trim().toUpperCase() === sku.trim().toUpperCase(),
        );
        found.push({
          model: (variant?.name || row.model).slice(0, MAX_NAME_CHARS),
          sku: sku.trim(),
          productName: variant?.name ?? row.model,
          source: 'matrix',
          sourceRefId: null,
          excerpt: `参数对比表产品列：${row.model}（${row.series ?? '未分组'}）`,
        });
      }
    }

    const merged: Map<string, FoundModel & { hits: number }> = new Map();
    for (const item of found) {
      const key: string = this.modelKey(item.model);
      if (!key) continue;
      const existing = merged.get(key);
      if (existing) {
        existing.hits += 1;
        if (!existing.sku && item.sku) existing.sku = item.sku;
        continue;
      }
      merged.set(key, { ...item, hits: 1 });
    }

    if (merged.size === 0) {
      return {
        scannedDocs: docs.length,
        scannedFaqs: faqs.length,
        newCandidates: 0,
        updatedCandidates: 0,
      };
    }

    const keys: string[] = Array.from(merged.keys());
    const existingRows: { modelKey: string }[] = await this.db
      .select({ modelKey: productModelCandidate.modelKey })
      .from(productModelCandidate)
      .where(inArray(productModelCandidate.modelKey, keys));
    const existingKeys: Set<string> = new Set(
      existingRows.map((row: { modelKey: string }) => row.modelKey),
    );

    const values: (typeof productModelCandidate.$inferInsert)[] = [];
    merged.forEach((item, key: string) => {
      if (values.length >= MAX_SCAN_CANDIDATES) return;
      values.push({
        model: item.model,
        modelKey: key,
        sku: item.sku,
        productName: item.productName,
        source: item.source,
        sourceRefId: item.sourceRefId,
        sourceExcerpt: item.excerpt,
        hitCount: item.hits,
        lastSeenAt: new Date(),
        updatedAt: new Date(),
        updatedBy: operator,
      });
    });

    await this.db
      .insert(productModelCandidate)
      .values(values)
      .onConflictDoUpdate({
        target: productModelCandidate.modelKey,
        set: {
          sku: sql`coalesce(excluded.sku, ${productModelCandidate.sku})`,
          productName: sql`coalesce(excluded.product_name, ${productModelCandidate.productName})`,
          source: sql`excluded.source`,
          sourceExcerpt: sql`excluded.source_excerpt`,
          hitCount: sql`${productModelCandidate.hitCount} + excluded.hit_count`,
          lastSeenAt: new Date(),
          updatedAt: new Date(),
          updatedBy: operator,
        },
      });

    this.logger.log(
      `catalog scan: docs=${docs.length} faqs=${faqs.length} candidates=${values.length}`,
    );
    return {
      scannedDocs: docs.length,
      scannedFaqs: faqs.length,
      newCandidates: values.filter((row) => !existingKeys.has(row.modelKey))
        .length,
      updatedCandidates: values.filter((row) => existingKeys.has(row.modelKey))
        .length,
    };
  }

  async approve(
    id: string,
    operator: string,
    dto: ApproveCatalogCandidateRequest,
  ): Promise<CatalogCandidate> {
    const row: CandidateRow | undefined = await this.findCandidate(id);
    if (!row) throw new NotFoundException('候选型号不存在');

    const sku: string = (dto.sku ?? row.sku ?? '').trim();
    if (!sku) {
      throw new BadRequestException('入库需要填写 SKU，可从商详页或销售系统获取');
    }
    const productName: string = (
      dto.productName ??
      row.productName ??
      row.model
    ).trim();

    await this.db
      .insert(skuProducts)
      .values({
        sku,
        productName,
        productCategory: 'whole',
        updatedBy: operator,
      })
      .onConflictDoUpdate({
        target: skuProducts.sku,
        set: {
          productName: sql`excluded.product_name`,
          updatedAt: new Date(),
          updatedBy: operator,
        },
      });

    const [updated] = await this.db
      .update(productModelCandidate)
      .set({
        status: 'approved',
        sku,
        productName,
        reviewedAt: new Date(),
        reviewedBy: operator,
        updatedAt: new Date(),
        updatedBy: operator,
      })
      .where(eq(productModelCandidate.id, id))
      .returning();
    if (!updated) throw new NotFoundException('候选型号不存在');
    return mapCandidate(updated);
  }

  async reject(
    id: string,
    operator: string,
    note: string,
  ): Promise<CatalogCandidate> {
    const row: CandidateRow | undefined = await this.findCandidate(id);
    if (!row) throw new NotFoundException('候选型号不存在');
    const [updated] = await this.db
      .update(productModelCandidate)
      .set({
        status: 'rejected',
        reviewNote: note.trim() || '确认不是需要入库的型号',
        reviewedAt: new Date(),
        reviewedBy: operator,
        updatedAt: new Date(),
        updatedBy: operator,
      })
      .where(eq(productModelCandidate.id, id))
      .returning();
    if (!updated) throw new NotFoundException('候选型号不存在');
    return mapCandidate(updated);
  }

  private async findCandidate(id: string): Promise<CandidateRow | undefined> {
    const rows: CandidateRow[] = await this.db
      .select()
      .from(productModelCandidate)
      .where(eq(productModelCandidate.id, id))
      .limit(1);
    return rows[0];
  }

  private async loadSkus(): Promise<SkuRow[]> {
    return this.db
      .select({
        sku: skuProducts.sku,
        productName: skuProducts.productName,
        productCategory: skuProducts.productCategory,
      })
      .from(skuProducts)
      .orderBy(desc(skuProducts.updatedAt))
      .limit(MAX_SKU_ROWS);
  }

  private async loadMatrix(): Promise<MatrixRow[]> {
    const rows = await this.db
      .select({
        model: productMatrixModel.model,
        series: productMatrixModel.series,
        skus: productMatrixModel.skus,
        variants: productMatrixModel.variants,
      })
      .from(productMatrixModel)
      .limit(MAX_MATRIX_ROWS);
    return rows.map(
      (row: {
        model: string;
        series: string | null;
        skus: string[];
        variants: unknown;
      }): MatrixRow => ({
        model: row.model,
        series: row.series,
        skus: Array.isArray(row.skus) ? row.skus : [],
        variants: this.parseVariants(row.variants),
      }),
    );
  }

  private parseVariants(value: unknown): Array<{ sku: string; name: string }> {
    if (!Array.isArray(value)) return [];
    return value
      .filter(
        (item): item is Record<string, unknown> =>
          typeof item === 'object' && item !== null,
      )
      .map((item) => ({
        sku: typeof item.sku === 'string' ? item.sku : '',
        name: typeof item.name === 'string' ? item.name : '',
      }))
      .filter((item) => item.sku || item.name);
  }

  private async loadDocs(): Promise<
    Array<{ id: string; name: string; model: string | null }>
  > {
    return this.db
      .select({
        id: presalesDoc.id,
        name: presalesDoc.name,
        model: presalesDoc.model,
      })
      .from(presalesDoc)
      .orderBy(desc(presalesDoc.updatedAt))
      .limit(MAX_SCAN_DOCS);
  }

  private async loadFaqs(): Promise<
    Array<{ id: string; question: string; answer: string }>
  > {
    return this.db
      .select({
        id: faqItems.id,
        question: faqItems.question,
        answer: faqItems.answer,
      })
      .from(faqItems)
      .where(inArray(faqItems.status, ['approved', 'pending']))
      .orderBy(desc(faqItems.updatedAt))
      .limit(MAX_SCAN_FAQS);
  }

  private async countRelationPending(): Promise<number> {
    const [row] = await this.db
      .select({ count: sql<number>`count(*)::int` })
      .from(modelRelations)
      .where(eq(modelRelations.status, 'pending'));
    return Number(row?.count ?? 0);
  }

  private async countCandidatePending(): Promise<number> {
    const [row] = await this.db
      .select({ count: sql<number>`count(*)::int` })
      .from(productModelCandidate)
      .where(eq(productModelCandidate.status, 'pending'));
    return Number(row?.count ?? 0);
  }

  private async lastScannedAt(): Promise<string | null> {
    const [row] = await this.db
      .select({ lastSeenAt: productModelCandidate.lastSeenAt })
      .from(productModelCandidate)
      .orderBy(desc(productModelCandidate.lastSeenAt))
      .limit(1);
    return row?.lastSeenAt ? row.lastSeenAt.toISOString() : null;
  }

  private async listPendingCandidates(): Promise<CatalogCandidate[]> {
    const rows: CandidateRow[] = await this.db
      .select()
      .from(productModelCandidate)
      .where(eq(productModelCandidate.status, 'pending'))
      .orderBy(desc(productModelCandidate.lastSeenAt))
      .limit(MAX_CANDIDATES);
    return rows.map(mapCandidate);
  }

  private diffCounts(
    skus: SkuRow[],
    matrix: MatrixRow[],
  ): { matrixOnly: number; skuOnly: number } {
    const knownSkus: Set<string> = new Set(
      skus.map((row: SkuRow) => row.sku.trim().toUpperCase()),
    );
    const matrixSkus: Set<string> = new Set();
    matrix.forEach((row: MatrixRow) =>
      row.skus.forEach((sku: string) => {
        if (sku.trim()) matrixSkus.add(sku.trim().toUpperCase());
      }),
    );
    const matrixNames: string[] = matrix.map((row: MatrixRow) => row.model);
    const matrixTokens: Set<string> = this.modelTokens(matrixNames.join(' '));
    const matrixOnly: number = Array.from(matrixSkus).filter(
      (sku: string) => !knownSkus.has(sku),
    ).length;
    const skuOnly: number = skus.filter(
      (row: SkuRow) =>
        this.needsMatrixColumn(row, matrixTokens) &&
        !matrixSkus.has(row.sku.trim().toUpperCase()) &&
        !this.matchesAny(row.productName, matrixNames),
    ).length;
    return { matrixOnly, skuOnly };
  }

  private async buildDiffs(
    skus: SkuRow[],
    matrix: MatrixRow[],
  ): Promise<CatalogDiffItem[]> {
    const knownSkus: Set<string> = new Set(
      skus.map((row: SkuRow) => row.sku.trim().toUpperCase()),
    );
    const matrixSkus: Set<string> = new Set();
    matrix.forEach((row: MatrixRow) =>
      row.skus.forEach((sku: string) => {
        if (sku.trim()) matrixSkus.add(sku.trim().toUpperCase());
      }),
    );
    const matrixNames: string[] = matrix.map((row: MatrixRow) => row.model);
    const diffs: CatalogDiffItem[] = [];

    for (const row of matrix) {
      for (const sku of row.skus) {
        const key: string = sku.trim().toUpperCase();
        if (!key || knownSkus.has(key)) continue;
        const variant = row.variants.find(
          (item) => item.sku.trim().toUpperCase() === key,
        );
        diffs.push({
          kind: 'matrix_only',
          model: variant?.name || row.model,
          sku: sku.trim(),
          productName: variant?.name ?? null,
          detail: `参数对比表变体「${variant?.name ?? sku}」（列：${row.model}）在 SKU 目录未收录，可确认后入库`,
        });
        if (diffs.length >= MAX_DIFF_ITEMS) break;
      }
      if (diffs.length >= MAX_DIFF_ITEMS) break;
    }

    let skuOnlyShown = 0;
    const matrixTokens: Set<string> = this.modelTokens(matrixNames.join(' '));
    for (const row of skus) {
      if (skuOnlyShown >= MAX_SKU_ONLY_DIFFS) break;
      if (!this.needsMatrixColumn(row, matrixTokens)) continue;
      if (matrixSkus.has(row.sku.trim().toUpperCase())) continue;
      if (this.matchesAny(row.productName, matrixNames)) continue;
      diffs.push({
        kind: 'sku_only',
        model: row.productName,
        sku: row.sku,
        productName: row.productName,
        detail: 'SKU 目录有该型号，参数对比表未覆盖（补列后才有参数依据）',
      });
      skuOnlyShown += 1;
    }

    const relations = await this.db
      .select({
        modelName: modelRelations.modelName,
        inheritedModel: modelRelations.inheritedModel,
        relationType: modelRelations.relationType,
      })
      .from(modelRelations)
      .where(eq(modelRelations.status, 'pending'))
      .limit(MAX_DIFF_ITEMS);
    relations.forEach(
      (row: {
        modelName: string;
        inheritedModel: string;
        relationType: string;
      }) => {
        diffs.push({
          kind: 'relation_pending',
          model: row.modelName,
          sku: null,
          productName: null,
          detail: `待确认关系：${row.modelName} → ${row.inheritedModel}（${row.relationType}）`,
        });
      },
    );

    return diffs;
  }

  private extractModelTokens(
    text: string,
  ): Array<{ model: string; sku: string | null; excerpt: string }> {
    const result: Array<{ model: string; sku: string | null; excerpt: string }> =
      [];
    const seen: Set<string> = new Set();
    const models: string[] = text.match(MODEL_NAME_PATTERN) ?? [];
    const skus: string[] = text.match(SKU_TOKEN_PATTERN) ?? [];
    const push = (model: string, sku: string | null, anchor: string): void => {
      const trimmed: string = model.trim();
      const key: string = this.modelKey(trimmed);
      if (!key || seen.has(key)) return;
      seen.add(key);
      result.push({
        model: trimmed,
        sku,
        excerpt: this.excerptAround(text, anchor),
      });
    };
    models.forEach((model: string) => push(model, null, model));
    skus.forEach((sku: string) => push(sku, sku, sku));
    return result;
  }

  private excerptAround(text: string, anchor: string): string {
    const index: number = text.indexOf(anchor);
    if (index < 0) return text.slice(0, MAX_EXCERPT_CHARS);
    const start: number = Math.max(0, index - 60);
    return text.slice(start, start + MAX_EXCERPT_CHARS).replace(/\s+/g, ' ');
  }

  private modelKey(value: string): string {
    return normalizeMatchText(value).slice(0, MAX_NAME_CHARS);
  }

  private matchesAny(value: string, candidates: string[]): boolean {
    const key: string = this.modelKey(value);
    if (key.length < MIN_BLURB_MATCH_CHARS) return false;
    return candidates.some((candidate: string) => {
      const other: string = this.modelKey(candidate);
      if (other.length < MIN_BLURB_MATCH_CHARS) return false;
      return key.includes(other) || other.includes(key);
    });
  }

  /**
   * 只在「参数对比表完全没有该型号系列」时提示补列：
   * 配件、定制项目以及矩阵已有同型号列的变体都不计入。
   */
  private needsMatrixColumn(row: SkuRow, matrixTokens: Set<string>): boolean {
    if (row.productCategory === 'accessory') return false;
    if (CUSTOM_NAME_PATTERN.test(row.productName)) return false;
    const tokens: string[] = Array.from(this.modelTokens(row.productName));
    if (tokens.length === 0) return false;
    return tokens.every((token: string) => !matrixTokens.has(token));
  }

  private modelTokens(value: string): Set<string> {
    const found: string[] = value.match(MODEL_TOKEN_PATTERN) ?? [];
    return new Set(
      found.map((token: string) => token.trim().toUpperCase()).filter(Boolean),
    );
  }

  /**
   * 已收录判定：SKU 直接命中；型号 token（J4012 / A205 / X30）全部在目录里出现过；
   * 或名称互相包含（兼容没有型号 token 的产品名，如 ODYSSEY-STM32MP157C）。
   */
  private isKnown(
    model: string,
    knownSkus: Set<string>,
    knownNames: string[],
    knownTokens: Set<string>,
  ): boolean {
    const sku: string = model.trim().toUpperCase();
    if (knownSkus.has(sku)) return true;
    const tokens: string[] = Array.from(this.modelTokens(model));
    if (
      tokens.length > 0 &&
      tokens.every((token: string) => knownTokens.has(token))
    ) {
      return true;
    }
    return this.matchesAny(model, knownNames);
  }
}
