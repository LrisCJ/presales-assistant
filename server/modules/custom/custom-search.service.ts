import { Inject, Injectable, Logger } from '@nestjs/common';
import { DRIZZLE_DATABASE, type PostgresJsDatabase } from '@lark-apaas/fullstack-nestjs-core';
import { and, eq, ilike, inArray, or, sql, type SQL } from 'drizzle-orm';

import {
  productMatrixCell,
  productMatrixModel,
  skuProducts,
} from '@server/database/schema';
import type {
  CustomAccessory,
  CustomProduct,
  CustomSearchResponse,
  CustomSpecRow,
} from '@shared/api.interface';

import { extractModelToken } from './accessory-extract';
import { CustomAccessoryService } from './custom-accessory.service';
import { CustomFavoriteService } from './custom-favorite.service';
import { sortBySeriesPriority } from './custom-series';
import { ProductSpecService } from '../sku/product-spec.service';

const MAX_CARDS = 3;
const MAX_PRODUCTS = 8;
const MAX_SPECS = 24;
const MAX_PARTS = 20;
const MAX_ACCESSORIES = 12;

/** 与 custom-series.ts 的优先级一致：六个系列在查询层就先排到前面，避免被 limit 截掉 */
const SERIES_ORDER_SQL = sql`case
  when ${skuProducts.productCategory} = 'accessory' then 9
  when ${skuProducts.productName} ~* 'recomputer[[:space:]_-]+super([^a-z]|$)' then 0
  when ${skuProducts.productName} ~* 'recomputer[[:space:]_-]+mini([^a-z]|$)' then 1
  when ${skuProducts.productName} ~* 'recomputer[[:space:]_-]+robotics([^a-z]|$)' then 2
  when ${skuProducts.productName} ~* 'recomputer[[:space:]_-]+industrial([^a-z]|$)' then 3
  when ${skuProducts.productName} ~* 'recomputer[[:space:]_-]+rugged([^a-z]|$)' then 4
  when ${skuProducts.productName} ~* 'recomputer[[:space:]_-]+classic([^a-z]|$)' then 5
  else 6
end`;

const REQUIREMENT_HINTS: { pattern: RegExp; terms: string[] }[] = [
  { pattern: /rs\s*-?\s*485|串口/i, terms: ['RS 485', 'RS485'] },
  { pattern: /rs\s*-?\s*422/i, terms: ['RS 422'] },
  { pattern: /rs\s*-?\s*232/i, terms: ['RS 232'] },
  { pattern: /5g/i, terms: ['5G'] },
  { pattern: /4g|lte/i, terms: ['4G', 'LTE'] },
  { pattern: /wi-?fi|无线|wlan/i, terms: ['Wi-Fi', 'WiFi', 'WLAN'] },
  { pattern: /\bcan\b|can\s*fd/i, terms: ['CAN'] },
  { pattern: /poe/i, terms: ['PoE', 'POE'] },
  { pattern: /网口|以太网|ethernet/i, terms: ['Ethernet'] },
  { pattern: /工业|industrial/i, terms: ['Industrial'] },
  { pattern: /网关|gateway|边缘计算|边缘|edge/i, terms: ['reComputer', 'Industrial'] },
  { pattern: /摄像|camera|csi/i, terms: ['CSI', 'Camera'] },
  { pattern: /gmsl/i, terms: ['GMSL'] },
  { pattern: /tpm|安全芯片/i, terms: ['TPM'] },
  { pattern: /ssd|存储|nvme/i, terms: ['SSD', 'NVMe'] },
  { pattern: /散热|风扇|fan/i, terms: ['Fan'] },
];

interface ProductRow {
  sku: string;
  productName: string;
  productUrl: string | null;
  productCategory: string;
}

type MatchType = CustomSearchResponse['matchType'];

@Injectable()
export class CustomSearchService {
  private readonly logger = new Logger(CustomSearchService.name);

  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
    private readonly specService: ProductSpecService,
    private readonly accessoryService: CustomAccessoryService,
    private readonly favoriteService: CustomFavoriteService,
  ) {}

  async search(keyword: string, userId: string | null): Promise<CustomSearchResponse> {
    const raw = keyword.trim().slice(0, 200);
    if (!raw) {
      return { keyword: raw, matchType: 'keyword', products: [], accessories: [] };
    }

    const matchType = this.detectMatchType(raw);
    const rows = sortBySeriesPriority(
      await this.findProducts(raw, matchType),
    );
    const favorites = userId
      ? await this.favoriteService.favoriteSkuSet(
          userId,
          rows.map((row) => row.sku),
        )
      : new Set<string>();

    const head = rows.slice(0, MAX_CARDS);
    const tail = rows.slice(MAX_CARDS);
    const headCards = await Promise.all(
      head.map((row) => this.buildCard(row, favorites.has(row.sku))),
    );
    const tailCards = tail.map((row) => this.buildCompactCard(row, favorites.has(row.sku)));

    const accessories =
      matchType === 'requirement'
        ? await this.searchAccessoriesByRequirement(raw)
        : await this.resolveAccessories(raw);

    return {
      keyword: raw,
      matchType,
      products: [...headCards, ...tailCards],
      accessories,
    };
  }

  private detectMatchType(raw: string): MatchType {
    if (/^\d{6,11}$/.test(raw)) return 'sku';
    if (/(?<![A-Za-z0-9])[JARX]\d{3,4}[A-Za-z]?(?![A-Za-z0-9])/i.test(raw)) return 'model';
    if (/[\s,，、;；/]/.test(raw) || raw.length > 12) return 'requirement';
    return 'keyword';
  }

  private async findProducts(raw: string, matchType: MatchType): Promise<ProductRow[]> {
    const conditions: SQL[] = [];
    if (matchType === 'sku') {
      conditions.push(eq(skuProducts.sku, raw));
    } else if (matchType === 'model') {
      const model = extractModelToken(raw) ?? raw;
      conditions.push(
        or(
          ilike(skuProducts.productName, `%${model}%`),
          eq(skuProducts.sku, model),
        ) as SQL,
      );
    } else {
      return this.findProductsByRequirement(raw);
    }

    const rows = await this.db
      .select({
        sku: skuProducts.sku,
        productName: skuProducts.productName,
        productUrl: skuProducts.productUrl,
        productCategory: skuProducts.productCategory,
      })
      .from(skuProducts)
      .where(and(...conditions))
      .orderBy(
        SERIES_ORDER_SQL,
        sql`case ${skuProducts.productCategory} when 'whole' then 0 when 'board' then 1 when 'module' then 2 else 3 end`,
        skuProducts.productName,
      )
      .limit(MAX_PRODUCTS);

    return rows;
  }

  /** 需求型查询：需求词映射 + 参数矩阵命中，先找候选再核对 */
  private async findProductsByRequirement(raw: string): Promise<ProductRow[]> {
    const terms = this.requirementTerms(raw);
    const nameConds = terms.map(
      (term: string) => ilike(skuProducts.productName, `%${term}%`) as SQL,
    );
    const byName = await this.db
      .select({
        sku: skuProducts.sku,
        productName: skuProducts.productName,
        productUrl: skuProducts.productUrl,
        productCategory: skuProducts.productCategory,
      })
      .from(skuProducts)
      .where(
        and(
          or(...nameConds) as SQL,
          sql`${skuProducts.productName} not ilike '%Carrier Board%'`,
        ),
      )
      .orderBy(
        SERIES_ORDER_SQL,
        sql`case ${skuProducts.productCategory} when 'whole' then 0 when 'board' then 1 when 'module' then 2 else 3 end`,
        skuProducts.productName,
      )
      .limit(6);

    const cells = await this.db
      .select({ productKey: productMatrixCell.productKey })
      .from(productMatrixCell)
      .where(
        or(
          ...terms.map(
            (term: string) => ilike(productMatrixCell.value, `%${term}%`) as SQL,
          ),
        ) as SQL,
      )
      .limit(80);
    const keys = [...new Set(cells.map((cell) => cell.productKey))];

    let byMatrix: ProductRow[] = [];
    if (keys.length > 0) {
      const models = await this.db
        .select({ variants: productMatrixModel.variants })
        .from(productMatrixModel)
        .where(inArray(productMatrixModel.productKey, keys))
        .limit(12);
      const skuSet = new Set<string>();
      for (const model of models) {
        const variants = Array.isArray(model.variants)
          ? (model.variants as { sku?: string }[])
          : [];
        for (const variant of variants) {
          if (variant?.sku) skuSet.add(variant.sku);
        }
      }
      if (skuSet.size > 0) {
        byMatrix = await this.db
          .select({
            sku: skuProducts.sku,
            productName: skuProducts.productName,
            productUrl: skuProducts.productUrl,
            productCategory: skuProducts.productCategory,
          })
          .from(skuProducts)
          .where(inArray(skuProducts.sku, [...skuSet]))
          .orderBy(SERIES_ORDER_SQL, skuProducts.productName)
          .limit(6);
      }
    }

    const merged = new Map<string, ProductRow>();
    for (const row of [...byName, ...byMatrix]) {
      if (!merged.has(row.sku)) merged.set(row.sku, row);
    }
    return [...merged.values()].slice(0, MAX_PRODUCTS);
  }

  private requirementTerms(raw: string): string[] {
    const fromHints = REQUIREMENT_HINTS.filter((hint) =>
      hint.pattern.test(raw),
    ).flatMap((hint) => hint.terms);
    const latin = raw.match(/[A-Za-z0-9][A-Za-z0-9._+-]{1,20}/g) ?? [];
    const merged = [...new Set([...fromHints, ...latin])]
      .filter((term: string) => term.length >= 2)
      .slice(0, 8);
    return merged.length > 0 ? merged : [raw];
  }

  /** 英文/数字整词 + 中文 2-gram，用于需求型查询 */
  private tokenize(raw: string): string[] {
    const latin = raw.match(/[A-Za-z0-9][A-Za-z0-9._-]{1,20}/g) ?? [];
    const hanBlocks = raw.replace(/[A-Za-z0-9\s\p{P}]/gu, ' ').split(/\s+/);
    const grams: string[] = [];
    for (const block of hanBlocks) {
      const text = block.trim();
      for (let index = 0; index + 2 <= text.length; index += 1) {
        grams.push(text.slice(index, index + 2));
      }
    }
    const tokens = [...new Set([...latin, ...grams])].slice(0, 8);
    return tokens.length > 0 ? tokens : [raw];
  }

  private async searchAccessoriesByRequirement(raw: string): Promise<CustomAccessory[]> {
    const tokens = this.tokenize(raw).slice(0, 3);
    const results = await Promise.all(
      tokens.map((token: string) =>
        this.accessoryService.list({ q: token, limit: 6 }).catch(() => ({ items: [], total: 0 })),
      ),
    );
    const seen = new Set<string>();
    const merged: CustomAccessory[] = [];
    for (const result of results) {
      for (const item of result.items) {
        if (seen.has(item.id)) continue;
        seen.add(item.id);
        merged.push(item);
        if (merged.length >= MAX_ACCESSORIES) return merged;
      }
    }
    return merged;
  }

  private async resolveAccessories(raw: string): Promise<CustomAccessory[]> {
    const result = await this.accessoryService
      .list({ q: raw, limit: MAX_ACCESSORIES })
      .catch(() => ({ items: [], total: 0 }));
    return result.items;
  }

  private async buildCard(row: ProductRow, favorite: boolean): Promise<CustomProduct> {
    const model = extractModelToken(row.productName);
    const accessories = await this.accessoryService
      .listForProduct(row.sku, model, MAX_ACCESSORIES)
      .catch(() => [] as CustomAccessory[]);

    let specs: CustomSpecRow[] = [];
    let partList: string[] = [];
    let documents: { title: string; url: string; kind: string }[] = [];
    let price: CustomProduct['price'] = null;
    let priceFetchedAt: string | null = null;
    let specStatus: CustomProduct['specStatus'] = 'missing';
    let specNote: string | null = '还没有配置商品详情页链接';

    if (row.productUrl) {
      try {
        const page = await this.specService.loadPage(row.productUrl);
        if (page.fetched) {
          specs = this.specService
            .specsFor(page, row.productName)
            .slice(0, MAX_SPECS)
            .map((item) => ({ label: item.label, value: item.value }));
          partList = page.partList.slice(0, MAX_PARTS);
          documents = page.documents.map((doc) => ({
            title: doc.title,
            url: doc.url,
            kind: doc.kind,
          }));
          price = page.price;
          priceFetchedAt = page.fetchedAt;
          specStatus = specs.length > 0 ? 'ok' : 'missing';
          specNote =
            specs.length > 0
              ? `来源：${row.productUrl}#specification`
              : '商详页没有可解析的规格表';
        } else {
          specStatus = 'failed';
          specNote = page.failureReason ?? '商详页暂时读不到，请稍后重试';
        }
      } catch (error: unknown) {
        const reason = error instanceof Error ? error.message : String(error);
        this.logger.warn(`load page failed sku=${row.sku}: ${reason}`);
        specStatus = 'failed';
        specNote = '商详页抓取失败，请检查网络或链接';
      }
    }

    return {
      sku: row.sku,
      productName: row.productName,
      productUrl: row.productUrl,
      productCategory: row.productCategory,
      model,
      specs,
      specStatus,
      specNote,
      partList,
      documents,
      price,
      priceFetchedAt,
      accessories,
      favorite,
    };
  }

  private buildCompactCard(row: ProductRow, favorite: boolean): CustomProduct {
    return {
      sku: row.sku,
      productName: row.productName,
      productUrl: row.productUrl,
      productCategory: row.productCategory,
      model: extractModelToken(row.productName),
      specs: [],
      specStatus: 'missing',
      specNote: '备选产品未抓取规格，点开商详页核对',
      partList: [],
      documents: [],
      price: null,
      priceFetchedAt: null,
      accessories: [],
      favorite,
    };
  }
}
