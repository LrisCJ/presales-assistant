import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { DRIZZLE_DATABASE, type PostgresJsDatabase } from '@lark-apaas/fullstack-nestjs-core';
import { and, count, desc, eq, ilike, inArray, or, sql, type SQL } from 'drizzle-orm';
import { flashConfigs, skuProducts } from '@server/database/schema';
import type {
  ProductFlashInfo,
  SkuImportRequest,
  SkuImportResult,
  SkuListQuery,
  SkuListResult,
  SkuProduct,
} from '@shared/api.interface';
import { isProductCategory } from '@shared/api.interface';
import { extractIdentifiers } from '@server/modules/rag/text-segmenter';

const NUMERIC_SKU_PATTERN = /\b\d{9,11}\b/g;
const ALNUM_SKU_PATTERN = /\b[A-Z]{1,2}\d{8,10}\b/g;
const MAX_SKUS_PER_QUESTION = 3;
const DEFAULT_PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 100;
const MAX_IMPORT_ROWS = 1000;
/** 问题里出现的产品线前缀，用于型号多命中时收窄 */
const MODEL_LINE_PATTERN = /(mini|super|industrial|rugged|robotics|classic|orind?)\s+([A-Za-z]{1,4}\d{3,5})/i;
const MAX_MODEL_HITS = 5;

export type SkuRow = typeof skuProducts.$inferSelect;

export function extractSkus(text: string): string[] {
  const found: string[] = [];
  const seen = new Set<string>();

  const collect = (pattern: RegExp): void => {
    const matches: string[] = text.match(pattern) ?? [];
    for (const raw of matches) {
      const key: string = raw.toUpperCase();
      if (seen.has(key)) continue;
      seen.add(key);
      found.push(raw);
    }
  };

  collect(ALNUM_SKU_PATTERN);
  collect(NUMERIC_SKU_PATTERN);
  return found.slice(0, MAX_SKUS_PER_QUESTION);
}

export function toSkuProduct(row: SkuRow): SkuProduct {
  return {
    sku: row.sku,
    productName: row.productName,
    productUrl: row.productUrl,
    productLine: row.productLine,
    productStage: row.productStage,
    team: row.team,
    statusNote: row.statusNote,
    wikiUrl: row.wikiUrl,
    productCategory: isProductCategory(row.productCategory)
      ? row.productCategory
      : 'whole',
    updatedAt: row.updatedAt instanceof Date ? row.updatedAt.toISOString() : String(row.updatedAt),
  };
}

@Injectable()
export class SkuService {
  constructor(@Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase) {}

  async list(query: SkuListQuery): Promise<SkuListResult> {
    const page: number = Math.max(1, Number(query.page) || 1);
    const pageSize: number = Math.min(
      MAX_PAGE_SIZE,
      Math.max(1, Number(query.pageSize) || DEFAULT_PAGE_SIZE),
    );
    const keyword: string = (query.keyword ?? '').trim();
    const pattern: string = `%${keyword}%`;
    const offset: number = (page - 1) * pageSize;

    const filters: SQL[] = [];
    if (keyword) {
      const keywordFilter = or(
        ilike(skuProducts.sku, pattern),
        ilike(skuProducts.productName, pattern),
      );
      if (keywordFilter) filters.push(keywordFilter);
    }
    if (query.category) {
      filters.push(eq(skuProducts.productCategory, query.category));
    }
    const where = filters.length > 0 ? and(...filters) : undefined;

    const rows: SkuRow[] = await this.db
      .select()
      .from(skuProducts)
      .where(where)
      .orderBy(desc(skuProducts.updatedAt))
      .limit(pageSize)
      .offset(offset);

    const totalRows = await this.db
      .select({ total: count() })
      .from(skuProducts)
      .where(where);

    return {
      items: rows.map((row: SkuRow) => toSkuProduct(row)),
      total: totalRows[0]?.total ?? 0,
      page,
      pageSize,
    };
  }

  async findBySku(sku: string): Promise<SkuProduct | null> {
    const row: SkuRow | undefined = await this.findRowBySku(sku);
    return row ? toSkuProduct(row) : null;
  }

  /** 按产品名匹配（商详页标题里的短名）：精确命中，或以该名开头且唯一命中 */
  async findProductByName(name: string): Promise<SkuProduct | null> {
    const target: string = name.trim();
    if (target.length === 0) return null;

    const exact: SkuRow[] = await this.db
      .select()
      .from(skuProducts)
      .where(sql`lower(${skuProducts.productName}) = ${target.toLowerCase()}`)
      .limit(1);
    if (exact[0]) return toSkuProduct(exact[0]);

    const prefixed: SkuRow[] = await this.db
      .select()
      .from(skuProducts)
      .where(ilike(skuProducts.productName, `${target}%`))
      .limit(MAX_MODEL_HITS);
    return prefixed.length === 1 ? toSkuProduct(prefixed[0]) : null;
  }

  async findRowBySku(sku: string): Promise<SkuRow | null> {
    const rows: SkuRow[] = await this.db
      .select()
      .from(skuProducts)
      .where(sql`upper(${skuProducts.sku}) = ${sku.trim().toUpperCase()}`)
      .limit(1);
    return rows[0] ?? null;
  }

  async resolveProducts(question: string): Promise<SkuProduct[]> {
    const skus: string[] = extractSkus(question);
    if (skus.length === 0) return [];

    const upper: string[] = skus.map((item: string) => item.toUpperCase());
    const rows: SkuRow[] = await this.db
      .select()
      .from(skuProducts)
      .where(sql`upper(${skuProducts.sku}) in (${sql.join(
        upper.map((item: string) => sql`${item}`),
        sql`, `,
      )})`);

    const bySku = new Map<string, SkuRow>();
    for (const row of rows) {
      bySku.set(row.sku.toUpperCase(), row);
    }

    return upper
      .map((item: string) => bySku.get(item))
      .filter((row: SkuRow | undefined): row is SkuRow => Boolean(row))
      .map((row: SkuRow) => toSkuProduct(row));
  }

  async findFlashes(sku: string): Promise<ProductFlashInfo[]> {
    const rows: (typeof flashConfigs.$inferSelect)[] = await this.db
      .select()
      .from(flashConfigs)
      .where(sql`upper(${flashConfigs.sku}) = ${sku.trim().toUpperCase()}`)
      .orderBy(sql`${flashConfigs.imageDate} desc nulls last`, flashConfigs.sourceKey);

    return rows.map((row) => ({
      sourceKey: row.sourceKey,
      productLabel: row.productLabel,
      flashScript: row.flashScript,
      flashImage: row.flashImage,
      jetpackVersion: row.jetpackVersion,
      l4tVersion: row.l4tVersion,
      imageDate: row.imageDate,
      currentStatus: row.currentStatus,
      pcbaCode: row.pcbaCode,
      pcbaBoard: row.pcbaBoard,
      matchKind: row.matchKind,
      matchConfidence:
        row.matchConfidence === 'high' || row.matchConfidence === 'medium'
          ? row.matchConfidence
          : 'low',
      customized: row.customized,
    }));
  }

  /**
   * 问题里没有 SKU、只报了型号时，按产品名反查：唯一命中才采用，多命中且无法用产品线
   * 前缀收窄则不注入，避免把别的型号的文档张冠李戴。
   */
  async resolveByModelName(question: string): Promise<SkuProduct[]> {
    if (extractSkus(question).length > 0) return [];
    const tokens: string[] = extractIdentifiers(question)
      .filter((item: string) => /[A-Za-z]/.test(item) && /\d{3,5}/.test(item))
      .slice(0, 2);
    if (tokens.length === 0) return [];
    const asksCarrier: boolean = /载板|carrier|开发板/i.test(question);

    const lineMatch: RegExpMatchArray | null = question.match(MODEL_LINE_PATTERN);
    for (const token of tokens) {
      if (lineMatch) {
        const linePrefix: string = lineMatch[1].toLowerCase();
        const exactRows: SkuRow[] = await this.db
          .select()
          .from(skuProducts)
          .where(
            and(
              ilike(skuProducts.productName, `%${linePrefix} ${token}%`),
              eq(skuProducts.productCategory, 'whole'),
            ),
          )
          .limit(MAX_MODEL_HITS);
        const exactWhole: SkuRow[] = exactRows.filter((row: SkuRow) =>
          this.isWholeMachine(row, asksCarrier),
        );
        if (exactWhole.length === 1) return [toSkuProduct(exactWhole[0])];
        if (exactWhole.length > 1 && exactWhole.length <= MAX_MODEL_HITS) {
          const shortest: SkuRow = [...exactWhole].sort(
            (a: SkuRow, b: SkuRow) => a.productName.length - b.productName.length,
          )[0];
          return [toSkuProduct(shortest)];
        }
      }

      const rows: SkuRow[] = await this.db
        .select()
        .from(skuProducts)
        .where(
            and(
              ilike(skuProducts.productName, `%${token}%`),
              eq(skuProducts.productCategory, 'whole'),
            ),
          )
          .limit(MAX_MODEL_HITS);
      const wholeRows: SkuRow[] = rows.filter((row: SkuRow) =>
        this.isWholeMachine(row, asksCarrier),
      );
      if (wholeRows.length === 1) return [toSkuProduct(wholeRows[0])];
    }
    return [];
  }

  /** 客户问整机型号时，名称里带载板 / 扩展板字样的条目不应被当成整机 */
  private isWholeMachine(row: SkuRow, asksCarrier: boolean): boolean {
    if (asksCarrier) return true;
    return !/carrier board|载板|extension board|扩展板/i.test(row.productName);
  }

  async importRows(request: SkuImportRequest): Promise<SkuImportResult> {
    const incoming = Array.isArray(request?.rows) ? request.rows : [];
    if (incoming.length === 0) {
      throw new BadRequestException('未提供 SKU 数据');
    }
    if (incoming.length > MAX_IMPORT_ROWS) {
      throw new BadRequestException(`单次最多导入 ${MAX_IMPORT_ROWS} 条`);
    }

    const normalized = incoming
      .map((row) => ({
        sku: (row.sku ?? '').trim(),
        productName: (row.productName ?? '').trim(),
        productUrl: (row.productUrl ?? '').trim() || null,
        productLine: (row.productLine ?? '').trim() || null,
        productStage: (row.productStage ?? '').trim() || null,
        team: (row.team ?? '').trim() || null,
        statusNote: (row.statusNote ?? '').trim() || null,
      }))
      .filter((row) => row.sku.length > 0 && row.productName.length > 0);

    if (normalized.length === 0) {
      throw new BadRequestException('SKU 与产品名称不能为空');
    }

    const skus: string[] = normalized.map((row) => row.sku);
    const existing = await this.db
      .select({ sku: skuProducts.sku })
      .from(skuProducts)
      .where(inArray(skuProducts.sku, skus));
    const existingSet = new Set<string>(existing.map((row: { sku: string }) => row.sku));

    await this.db
      .insert(skuProducts)
      .values(normalized)
      .onConflictDoUpdate({
        target: skuProducts.sku,
        set: {
          productName: sql`excluded.product_name`,
          productUrl: sql`excluded.product_url`,
          productLine: sql`excluded.product_line`,
          productStage: sql`excluded.product_stage`,
          team: sql`excluded.team`,
          statusNote: sql`excluded.status_note`,
          updatedAt: new Date(),
        },
      });

    const updated: number = normalized.filter((row) => existingSet.has(row.sku)).length;
    return {
      received: normalized.length,
      inserted: normalized.length - updated,
      updated,
    };
  }
}
