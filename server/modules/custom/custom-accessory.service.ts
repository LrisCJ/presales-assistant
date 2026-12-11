import {
  BadGatewayException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { DRIZZLE_DATABASE, type PostgresJsDatabase } from '@lark-apaas/fullstack-nestjs-core';
import { CapabilityService } from '@lark-apaas/fullstack-nestjs-core';
import { and, desc, eq, ilike, isNull, or, sql, type SQL } from 'drizzle-orm';

import {
  customAccessory,
  customAccessoryCandidate,
  skuProducts,
} from '@server/database/schema';
import type {
  CustomAccessory,
  CustomAccessoryCandidate,
  CustomAccessoryDraft,
  CustomAccessoryListResponse,
  CustomAccessoryQuery,
  CustomCandidateStatus,
  CustomScanRequest,
  CustomScanResponse,
} from '@shared/api.interface';
import type { PresalesDocParserOutput } from '@shared/plugin-types';

import {
  EXTRACT_SYSTEM_PROMPT,
  extractModelToken,
  parseExtractedItems,
} from './accessory-extract';
import type { CustomCandidateQueryDto } from './custom.dto';
import { collectStreamText } from '../rag/capability-stream';
import { WebPageService } from '../rag/web-page.service';
import { SkuService } from '../sku/sku.service';
import { ProductSpecService } from '../sku/product-spec.service';

const AI_INSTANCE_ID = 'presales_answer_generator';
const DOC_PARSER_INSTANCE_ID = 'presales_doc_parser';
const SOURCE_TEXT_LIMIT = 14000;
const AI_TIMEOUT_MS = 120_000;
const MAX_SOURCES = 3;

interface ScanSource {
  kind: 'wiki' | 'manual' | 'page';
  url: string;
  title: string;
}

const withTimeout = <T>(task: Promise<T>, timeoutMs: number, label: string): Promise<T> =>
  new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label}超时`)), timeoutMs);
    task
      .then((value: T) => {
        clearTimeout(timer);
        resolve(value);
      })
      .catch((error: unknown) => {
        clearTimeout(timer);
        reject(error instanceof Error ? error : new Error(String(error)));
      });
  });

const toIso = (value: Date | string | null): string =>
  value instanceof Date ? value.toISOString() : (value ?? '');

@Injectable()
export class CustomAccessoryService {
  private readonly logger = new Logger(CustomAccessoryService.name);

  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
    @Inject(CapabilityService) private readonly capabilityService: CapabilityService,
    private readonly webPageService: WebPageService,
    private readonly skuService: SkuService,
    private readonly specService: ProductSpecService,
  ) {}

  async list(query: CustomAccessoryQuery): Promise<CustomAccessoryListResponse> {
    const conditions: SQL[] = [eq(customAccessory.status, 'active')];
    if (query.category) {
      conditions.push(eq(customAccessory.category, query.category));
    }
    if (query.itemType) {
      conditions.push(eq(customAccessory.itemType, query.itemType));
    }
    if (query.hostSku) {
      conditions.push(eq(customAccessory.hostSku, query.hostSku));
    }
    if (query.hostModel) {
      conditions.push(ilike(customAccessory.hostModel, `%${query.hostModel}%`));
    }
    if (query.q) {
      const like = `%${query.q}%`;
      conditions.push(
        or(
          ilike(customAccessory.name, like),
          ilike(customAccessory.sku, like),
          ilike(customAccessory.interfaceNote, like),
          ilike(customAccessory.specNote, like),
          ilike(customAccessory.hostModel, like),
          sql`${customAccessory.name} % ${like}`,
        ) as SQL,
      );
    }

    const limit = query.limit ?? 50;
    const rows = await this.db
      .select()
      .from(customAccessory)
      .where(and(...conditions))
      .orderBy(customAccessory.hostModel, customAccessory.sortOrder, customAccessory.name)
      .limit(limit);

    const totalRows = await this.db
      .select({ value: sql<number>`count(*)` })
      .from(customAccessory)
      .where(and(...conditions));

    return {
      items: rows.map((row) => this.toAccessory(row)),
      total: Number(totalRows[0]?.value ?? rows.length),
    };
  }

  /** 产品卡上展示：命中型号/SKU 的配件，没有则给通用条目 */
  async listForProduct(
    sku: string | null,
    model: string | null,
    limit = 12,
  ): Promise<CustomAccessory[]> {
    const scope: SQL[] = [];
    if (sku) scope.push(eq(customAccessory.hostSku, sku));
    if (model) scope.push(ilike(customAccessory.hostModel, `%${model}%`));

    if (scope.length > 0) {
      const rows = await this.db
        .select()
        .from(customAccessory)
        .where(and(eq(customAccessory.status, 'active'), or(...scope) as SQL))
        .orderBy(customAccessory.sortOrder, customAccessory.name)
        .limit(limit);
      if (rows.length > 0) return rows.map((row) => this.toAccessory(row));
    }

    const general = await this.db
      .select()
      .from(customAccessory)
      .where(
        and(
          eq(customAccessory.status, 'active'),
          isNull(customAccessory.hostModel),
          isNull(customAccessory.hostSku),
        ),
      )
      .orderBy(customAccessory.sortOrder, customAccessory.name)
      .limit(limit);
    return general.map((row) => this.toAccessory(row));
  }

  async listCandidates(query: CustomCandidateQueryDto): Promise<CustomAccessoryCandidate[]> {
    const status: CustomCandidateStatus = query.status ?? 'pending';
    const rows = await this.db
      .select()
      .from(customAccessoryCandidate)
      .where(eq(customAccessoryCandidate.status, status))
      .orderBy(desc(customAccessoryCandidate.createdAt))
      .limit(query.limit ?? 30);
    return rows.map((row) => this.toCandidate(row));
  }

  async scan(dto: CustomScanRequest, userId: string | null): Promise<CustomScanResponse> {
    const sources = await this.resolveSources(dto);
    if (sources.length === 0) {
      return {
        hostModel: dto.hostModel ?? null,
        hostSku: dto.hostSku ?? null,
        created: 0,
        updated: 0,
        candidates: [],
        failures: ['没有找到可抓取的 wiki 或手册来源，请填写型号、SKU 或直接给页面链接'],
      };
    }

    const hostModel = dto.hostModel ?? extractModelToken(sources[0]?.title ?? null) ?? null;
    const hostSku = dto.hostSku ?? null;
    const created: CustomAccessoryCandidate[] = [];
    const failures: string[] = [];
    let createdCount = 0;
    let updatedCount = 0;

    for (const source of sources.slice(0, MAX_SOURCES)) {
      try {
        const text = await this.readSource(source.url);
        if (text.trim().length < 40) {
          failures.push(`${source.url}：没读到正文`);
          continue;
        }
        const items = await this.enrichWithCatalog(await this.extractItems(text));
        if (items.length === 0) {
          failures.push(`${source.url}：没有抽取到可选配条目`);
          continue;
        }
        const saved = await this.upsertCandidate({
          hostModel,
          hostSku,
          sourceKind: source.kind,
          sourceUrl: source.url,
          sourceTitle: source.title,
          rawText: text.slice(0, 4000),
          items,
          userId,
        });
        created.push(saved.candidate);
        if (saved.applied === 'updated') updatedCount += 1;
        else createdCount += 1;
      } catch (error: unknown) {
        const reason = error instanceof Error ? error.message : String(error);
        this.logger.warn(`scan source failed url=${source.url}: ${reason}`);
        failures.push(`${source.url}：${reason}`);
      }
    }

    return {
      hostModel,
      hostSku,
      created: createdCount,
      updated: updatedCount,
      candidates: created,
      failures,
    };
  }

  async approve(
    candidateId: string,
    userId: string | null,
    itemOverride?: unknown,
  ): Promise<{
    candidate: CustomAccessoryCandidate;
    imported: number;
  }> {
    const rows = await this.db
      .select()
      .from(customAccessoryCandidate)
      .where(eq(customAccessoryCandidate.id, candidateId))
      .limit(1);
    const row = rows[0];
    if (!row) throw new NotFoundException('候选不存在或已被删除');
    if (row.status === 'approved') {
      return { candidate: this.toCandidate(row), imported: 0 };
    }

    const items = await this.enrichWithCatalog(
      this.normalizeStoredItems(itemOverride ?? row.items),
    );
    let imported = 0;
    for (const item of items) {
      const hostModel = row.hostModel ?? null;
      const hostSku = row.hostSku ?? null;
      const existing = await this.db
        .select({ id: customAccessory.id })
        .from(customAccessory)
        .where(
          and(
            hostModel ? eq(customAccessory.hostModel, hostModel) : isNull(customAccessory.hostModel),
            hostSku ? eq(customAccessory.hostSku, hostSku) : isNull(customAccessory.hostSku),
            eq(customAccessory.name, item.name),
          ),
        )
        .limit(1);

      if (existing[0]) {
        await this.db
          .update(customAccessory)
          .set({
            sku: item.sku,
            productUrl: item.productUrl,
            itemType: item.itemType,
            category: item.category,
            interfaceNote: item.interfaceNote,
            specNote: item.specNote,
            applicableNote: item.applicableNote,
            sourceUrl: row.sourceUrl,
            sourceNote: row.sourceTitle,
            status: 'active',
            updatedAt: new Date(),
          })
          .where(eq(customAccessory.id, existing[0].id));
      } else {
        await this.db.insert(customAccessory).values({
          hostModel,
          hostSku,
          name: item.name,
          sku: item.sku,
          productUrl: item.productUrl,
          itemType: item.itemType,
          category: item.category,
          interfaceNote: item.interfaceNote,
          specNote: item.specNote,
          applicableNote: item.applicableNote,
          sourceUrl: row.sourceUrl,
          sourceNote: row.sourceTitle,
          status: 'active',
        });
      }
      imported += 1;
    }

    const updated = await this.db
      .update(customAccessoryCandidate)
      .set({
        status: 'approved',
        reviewedAt: new Date(),
        reviewedBy: userId,
        updatedAt: new Date(),
      })
      .where(eq(customAccessoryCandidate.id, candidateId))
      .returning();

    const result = updated[0];
    if (!result) throw new NotFoundException('候选不存在或已被删除');
    return { candidate: this.toCandidate(result), imported };
  }

  async reject(candidateId: string, note: string | undefined, userId: string | null): Promise<CustomAccessoryCandidate> {
    const rows = await this.db
      .update(customAccessoryCandidate)
      .set({
        status: 'rejected',
        reviewNote: note ?? null,
        reviewedAt: new Date(),
        reviewedBy: userId,
        updatedAt: new Date(),
      })
      .where(eq(customAccessoryCandidate.id, candidateId))
      .returning();
    const row = rows[0];
    if (!row) throw new NotFoundException('候选不存在或已被删除');
    return this.toCandidate(row);
  }

  private async resolveSources(dto: CustomScanRequest): Promise<ScanSource[]> {
    if (dto.url) {
      const isPdf = /\.pdf(\?|#|$)/i.test(dto.url);
      return [
        {
          kind: isPdf ? 'manual' : 'page',
          url: dto.url,
          title: dto.hostModel ?? (isPdf ? '手册' : '页面'),
        },
      ];
    }

    const product = await this.findHostProduct(dto);
    if (!product) return [];

    const sources: ScanSource[] = [];
    if (product.wikiUrl) {
      sources.push({
        kind: 'wiki',
        url: product.wikiUrl,
        title: `${product.productName} · Wiki`,
      });
    }

    const documents = Array.isArray(product.documents)
      ? (product.documents as { title?: string; url?: string; kind?: string }[])
      : [];
    let documentList = documents;
    if (documentList.length === 0 && product.productUrl) {
      const page = await this.specService
        .loadPage(product.productUrl)
        .catch(() => null);
      if (page?.fetched) {
        documentList = page.documents.map((doc) => ({
          title: doc.title,
          url: doc.url,
          kind: doc.kind,
        }));
      }
    }
    for (const doc of documentList) {
      if (!doc.url) continue;
      if (!/\.pdf(\?|#|$)/i.test(doc.url)) continue;
      if (doc.kind && doc.kind !== 'manual' && doc.kind !== 'datasheet') continue;
      sources.push({
        kind: 'manual',
        url: doc.url,
        title: doc.title ?? `${product.productName} · 手册`,
      });
      if (sources.length >= MAX_SOURCES) break;
    }

    if (sources.length === 0 && product.productUrl) {
      sources.push({
        kind: 'page',
        url: product.productUrl,
        title: `${product.productName} · 商品页`,
      });
    }
    return sources;
  }

  private async findHostProduct(dto: CustomScanRequest): Promise<{
    sku: string;
    productName: string;
    productUrl: string | null;
    wikiUrl: string | null;
    documents: unknown;
  } | null> {
    if (dto.hostSku) {
      const product = await this.skuService.findBySku(dto.hostSku);
      if (product) {
        const extra = product as { documents?: unknown };
        return {
          sku: product.sku,
          productName: product.productName,
          productUrl: product.productUrl ?? null,
          wikiUrl: product.wikiUrl ?? null,
          documents: extra.documents ?? [],
        };
      }
    }
    const model = dto.hostModel ?? dto.hostSku;
    if (!model) return null;
    const rows = await this.db
      .select({
        sku: skuProducts.sku,
        productName: skuProducts.productName,
        productUrl: skuProducts.productUrl,
        wikiUrl: skuProducts.wikiUrl,
        documents: skuProducts.documents,
      })
      .from(skuProducts)
      .where(
        and(
          or(
            ilike(skuProducts.productName, `%${model}%`),
            eq(skuProducts.sku, model),
          ) as SQL,
          sql`${skuProducts.productName} not ilike '%Carrier Board%'`,
        ),
      )
      .orderBy(desc(skuProducts.updatedAt))
      .limit(1);
    return rows[0] ?? null;
  }

  private async readSource(url: string): Promise<string> {
    const isPdf = /\.pdf(\?|#|$)/i.test(url);
    if (isPdf) {
      const result: unknown = await this.capabilityService
        .load(DOC_PARSER_INSTANCE_ID)
        .call('parseDocToMarkdown', { fileUrl: [url] });
      if (typeof result === 'object' && result !== null) {
        const content = (result as PresalesDocParserOutput).content;
        return typeof content === 'string' ? content : '';
      }
      return '';
    }
    const page = await this.webPageService.read(url);
    return page.text ?? '';
  }

  private async extractItems(text: string): Promise<CustomAccessoryDraft[]> {
    const task = (async (): Promise<CustomAccessoryDraft[]> => {
      try {
        const stream = await this.capabilityService
          .load(AI_INSTANCE_ID)
          .callStream('textGenerate', {
            system_prompt: EXTRACT_SYSTEM_PROMPT,
            user_content: text.slice(0, SOURCE_TEXT_LIMIT),
          });
        const output = await collectStreamText(
          stream,
          (chunk: Record<string, unknown>) =>
            typeof chunk.content === 'string' ? chunk.content : '',
          SOURCE_TEXT_LIMIT,
        );
        return parseExtractedItems(output);
      } catch (error: unknown) {
        const reason = error instanceof Error ? error.message : String(error);
        this.logger.warn(`accessory extract failed: ${reason}`);
        throw new BadGatewayException('配件抽取服务暂时不可用，请稍后重试');
      }
    })();

    return withTimeout(task, AI_TIMEOUT_MS, '配件抽取');
  }

  private async upsertCandidate(input: {
    hostModel: string | null;
    hostSku: string | null;
    sourceKind: string;
    sourceUrl: string;
    sourceTitle: string;
    rawText: string;
    items: CustomAccessoryDraft[];
    userId: string | null;
  }): Promise<{
    applied: 'created' | 'updated';
    candidate: CustomAccessoryCandidate;
  }> {
    const conditions: SQL[] = [
      input.hostModel ? eq(customAccessoryCandidate.hostModel, input.hostModel) : isNull(customAccessoryCandidate.hostModel),
      input.hostSku ? eq(customAccessoryCandidate.hostSku, input.hostSku) : isNull(customAccessoryCandidate.hostSku),
      eq(customAccessoryCandidate.sourceUrl, input.sourceUrl),
    ];
    const existing = await this.db
      .select({ id: customAccessoryCandidate.id, status: customAccessoryCandidate.status })
      .from(customAccessoryCandidate)
      .where(and(...conditions))
      .limit(1);

    if (existing[0]?.status === 'approved') {
      const rows = await this.db
        .select()
        .from(customAccessoryCandidate)
        .where(eq(customAccessoryCandidate.id, existing[0].id))
        .limit(1);
      const row = rows[0];
      if (row) return { applied: 'updated', candidate: this.toCandidate(row) };
    }

    const payload = {
      hostModel: input.hostModel,
      hostSku: input.hostSku,
      sourceKind: input.sourceKind,
      sourceUrl: input.sourceUrl,
      sourceTitle: input.sourceTitle.slice(0, 200),
      rawText: input.rawText,
      items: input.items,
      status: 'pending' as const,
      reviewNote: null,
      reviewedAt: null,
      reviewedBy: null,
      updatedAt: new Date(),
    };

    if (existing[0]) {
      const rows = await this.db
        .update(customAccessoryCandidate)
        .set(payload)
        .where(eq(customAccessoryCandidate.id, existing[0].id))
        .returning();
      const row = rows[0];
      if (!row) throw new NotFoundException('候选不存在');
      return { applied: 'updated', candidate: this.toCandidate(row) };
    }

    const rows = await this.db.insert(customAccessoryCandidate).values(payload).returning();
    const row = rows[0];
    if (!row) throw new NotFoundException('候选写入失败');
    return { applied: 'created', candidate: this.toCandidate(row) };
  }

  private async enrichWithCatalog(
    items: CustomAccessoryDraft[],
  ): Promise<CustomAccessoryDraft[]> {
    if (items.length === 0) return items;
    const rows = await this.db
      .select({
        sku: skuProducts.sku,
        productName: skuProducts.productName,
        productUrl: skuProducts.productUrl,
      })
      .from(skuProducts)
      .where(eq(skuProducts.productCategory, 'accessory'))
      .limit(300);
    if (rows.length === 0) return items;

    const norm = (value: string): string =>
      value.toLowerCase().replace(/[^a-z0-9\u4e00-\u9fa5]/g, '');

    return items.map((item: CustomAccessoryDraft) => {
      if (item.sku) return item;
      const target = norm(item.name);
      if (target.length < 6) return item;
      const hit = rows.find((row) => {
        const name = norm(row.productName);
        return name.includes(target) || (target.includes(name) && name.length >= 8);
      });
      if (!hit) return item;
      return {
        ...item,
        sku: hit.sku,
        productUrl: item.productUrl ?? hit.productUrl,
      };
    });
  }

  private normalizeStoredItems(value: unknown): CustomAccessoryDraft[] {
    if (!Array.isArray(value)) return [];
    const drafts: CustomAccessoryDraft[] = [];
    for (const raw of value) {
      if (typeof raw !== 'object' || raw === null) continue;
      const record = raw as Record<string, unknown>;
      if (typeof record.name !== 'string' || !record.name.trim()) continue;
      drafts.push({
        name: record.name.trim().slice(0, 200),
        sku: typeof record.sku === 'string' && record.sku.trim() ? record.sku.trim() : null,
        productUrl:
          typeof record.productUrl === 'string' && /^https?:\/\//i.test(record.productUrl)
            ? record.productUrl
            : null,
        itemType:
          record.itemType === 'included' ||
          record.itemType === 'custom' ||
          record.itemType === 'alternative'
            ? record.itemType
            : 'optional',
        category:
          typeof record.category === 'string' && record.category
            ? (record.category as CustomAccessory['category'])
            : 'other',
        interfaceNote:
          typeof record.interfaceNote === 'string' && record.interfaceNote
            ? record.interfaceNote.slice(0, 200)
            : null,
        specNote:
          typeof record.specNote === 'string' && record.specNote
            ? record.specNote.slice(0, 600)
            : null,
        applicableNote:
          typeof record.applicableNote === 'string' && record.applicableNote
            ? record.applicableNote.slice(0, 400)
            : null,
      });
    }
    return drafts;
  }

  private toAccessory(row: typeof customAccessory.$inferSelect): CustomAccessory {
    return {
      id: row.id,
      hostModel: row.hostModel,
      hostSku: row.hostSku,
      name: row.name,
      sku: row.sku,
      productUrl: row.productUrl,
      itemType: row.itemType as CustomAccessory['itemType'],
      category: row.category as CustomAccessory['category'],
      interfaceNote: row.interfaceNote,
      specNote: row.specNote,
      applicableNote: row.applicableNote,
      sourceUrl: row.sourceUrl,
      sourceNote: row.sourceNote,
      status: row.status as CustomAccessory['status'],
      sortOrder: row.sortOrder,
      createdAt: toIso(row.createdAt),
      updatedAt: toIso(row.updatedAt),
    };
  }

  private toCandidate(row: typeof customAccessoryCandidate.$inferSelect): CustomAccessoryCandidate {
    return {
      id: row.id,
      hostModel: row.hostModel,
      hostSku: row.hostSku,
      sourceKind: row.sourceKind,
      sourceUrl: row.sourceUrl,
      sourceTitle: row.sourceTitle,
      rawText: row.rawText,
      items: this.normalizeStoredItems(row.items),
      status: row.status as CustomCandidateStatus,
      reviewNote: row.reviewNote,
      createdAt: toIso(row.createdAt),
    };
  }
}
