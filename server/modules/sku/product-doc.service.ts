import { Inject, Injectable, Logger } from '@nestjs/common';
import { DRIZZLE_DATABASE, type PostgresJsDatabase } from '@lark-apaas/fullstack-nestjs-core';
import { eq } from 'drizzle-orm';
import { JSDOM } from 'jsdom';
import { skuProducts } from '@server/database/schema';
import type { ProductDocKind, ProductDocument } from '@shared/api.interface';
import { assertFetchableUrl } from '../rag/link-extractor';
import type { SkuRow } from './sku.service';

const FETCH_TIMEOUT_MS = 15000;
const MAX_HTML_CHARS = 3_000_000;
const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_DOCUMENTS = 15;

const BROWSER_UA =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';
const DOC_FILE_PATTERN = /.(pdf|zip|7z|rar|stp|step|stl|iges|igs|3mf|dxf|dwg|docx|xlsx|txt|md)(\?|#|$)/i;
const DATASHEET_PATTERN = /datasheet|data\s*sheet|数据手册|规格书/i;
const MODEL_FILE_PATTERN = /\.(stp|step|stl|iges|igs|3mf|dxf|dwg)(\?|#|$)/i;
const MODEL_TITLE_PATTERN = /3d\s*(file|model|drawing|图纸)|step\s*file|stp\s*file|三维模型/i;
const MANUAL_PATTERN = /user\s*manual|操作手册|用户手册|说明书/i;
const WIKI_HOST_PATTERN = /wiki\.seeedstudio\.com/i;
const WIKI_EXCLUDE_PATTERN =
  /wiki\.seeedstudio\.com\/(cloud|support|contact|about|distributors|category|tag|author|search)\/?$/i;
const SKU_PDF_PATTERN = /\/product_pdf\/([^/]+)\.pdf$/i;
const NOISE_TITLE_PATTERN = /edit this page|edit on github|^download pdf$/i;
const GITHUB_BLOB_PATTERN = /github\.com\/[^/]+\/[^/]+\/blob\//i;

export interface ProductDocResult {
  documents: ProductDocument[];
  wikiUrl: string | null;
  fetched: boolean;
}

function normalizeStoredDocuments(value: unknown): ProductDocument[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item: unknown): ProductDocument | null => {
      if (typeof item !== 'object' || item === null) return null;
      const record = item as Record<string, unknown>;
      const url: string = typeof record.url === 'string' ? record.url.trim() : '';
      const title: string =
        typeof record.title === 'string' ? record.title.trim() : '';
      if (!url) return null;
      const kind: ProductDocKind =
        record.kind === 'datasheet' ||
        record.kind === 'model' ||
        record.kind === 'manual' ||
        record.kind === 'wiki'
          ? record.kind
          : 'other';
      const normalizedKind: ProductDocKind =
        kind === 'other' && MODEL_FILE_PATTERN.test(url) ? 'model' : kind;
      return { title: title || url, url, kind: normalizedKind };
    })
    .filter((item: ProductDocument | null): item is ProductDocument => Boolean(item));
}

function classifyDoc(href: string, text: string): ProductDocKind {
  const haystack: string = `${text} ${href}`;
  if (DATASHEET_PATTERN.test(haystack)) return 'datasheet';
  if (MODEL_FILE_PATTERN.test(href) || MODEL_TITLE_PATTERN.test(text)) return 'model';
  if (MANUAL_PATTERN.test(haystack)) return 'manual';
  if (WIKI_HOST_PATTERN.test(href)) return 'wiki';
  return 'other';
}

@Injectable()
export class ProductDocService {
  private readonly logger = new Logger(ProductDocService.name);

  constructor(@Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase) {}

  async loadFor(product: SkuRow, force = false): Promise<ProductDocResult> {
    const cached: ProductDocument[] = normalizeStoredDocuments(product.documents);
    const fetchedAt: Date | null =
      product.documentsFetchedAt instanceof Date ? product.documentsFetchedAt : null;
    const fresh: boolean =
      fetchedAt !== null && Date.now() - fetchedAt.getTime() < CACHE_TTL_MS;

    if (!force && cached.length > 0 && fresh) {
      return { documents: cached, wikiUrl: product.wikiUrl, fetched: false };
    }

    const collected: ProductDocument[] = [];
    let wikiUrl: string | null = product.wikiUrl;

    if (product.productUrl) {
      const html: string | null = await this.fetchHtml(product.productUrl);
      if (html) {
        const parsed = this.parseDocuments(html, product.productUrl, product.sku);
        collected.push(...parsed.documents);
        const detectedWiki: string | null = parsed.wikiUrl;
        if (detectedWiki) wikiUrl = detectedWiki;
      }
    }

    if (wikiUrl) {
      const wikiHtml: string | null = await this.fetchHtml(wikiUrl);
      if (wikiHtml) {
        collected.push(...this.parseDocuments(wikiHtml, wikiUrl, product.sku).documents);
      }
    }

    const documents: ProductDocument[] = this.sortDocuments(
      this.dedupe(collected),
      product.sku,
    ).slice(0, MAX_DOCUMENTS);
    if (documents.length === 0 && cached.length > 0) {
      return { documents: cached, wikiUrl, fetched: true };
    }

    // 与已缓存文档取并集：单次抓取抳动（版面变动 / 限流回退页）不应让已收录的 3D 模型等文档消失
    const merged: ProductDocument[] = this.sortDocuments(
      this.dedupe([...documents, ...cached]),
      product.sku,
    ).slice(0, MAX_DOCUMENTS);

    try {
      await this.db
        .update(skuProducts)
        .set({
          documents: merged,
          wikiUrl,
          documentsFetchedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(skuProducts.sku, product.sku))
        .returning({ id: skuProducts.id });
    } catch (error) {
      this.logger.warn(
        `sku documents cache write failed: sku=${product.sku} reason=${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }

    return { documents: merged, wikiUrl, fetched: true };
  }

  private dedupe(items: ProductDocument[]): ProductDocument[] {
    const seen = new Set<string>();
    const result: ProductDocument[] = [];
    for (const item of items) {
      const key: string = item.url.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      result.push(item);
    }
    return result;
  }

  private sortDocuments(items: ProductDocument[], sku: string): ProductDocument[] {
    const rank = (item: ProductDocument): number => {
      let score = 0;
      if (item.kind === 'datasheet') score += 4;
      if (item.url.toLowerCase().includes(sku.toLowerCase())) score += 2;
      if (/certificate/i.test(item.url)) score += 1;
      return score;
    };
    return [...items].sort((a: ProductDocument, b: ProductDocument) => rank(b) - rank(a));
  }

  private pickWikiUrl(
    candidates: string[],
    productUrl: string | null,
    sku: string,
  ): string | null {
    if (candidates.length === 0) return null;

    const tokens: string[] = [];
    if (productUrl) {
      const slug: string = (productUrl.toLowerCase().split('/').pop() ?? '').replace(
        /\.html.*$/,
        '',
      );
      for (const token of slug.split('-')) {
        if (token.length >= 3 && !/^\d+$/.test(token) && token !== 'www') {
          tokens.push(token);
        }
      }
    }

    let best: string | null = null;
    let bestScore = 0;
    const productIsSuperSeries: boolean =
      tokens.includes('super') || tokens.includes('mini');
    for (const candidate of candidates) {
      const lower: string = candidate.toLowerCase();
      // 非 Super 机型不引用 Super 页面：商详页常推荐 Super 系列 Wiki，按 slug 排除
      if (
        !productIsSuperSeries &&
        candidates.length > 1 &&
        /super/i.test(lower)
      ) {
        continue;
      }
      let score = 0;
      if (lower.includes(sku.toLowerCase())) score += 5;
      for (const token of tokens) {
        if (lower.includes(token)) score += 1;
      }
      if (score > bestScore) {
        bestScore = score;
        best = candidate;
      }
    }

    return bestScore > 0 ? best : null;
  }

  private parseDocuments(
    html: string,
    baseUrl: string,
    sku: string,
  ): { documents: ProductDocument[]; wikiUrl: string | null } {
    const documents: ProductDocument[] = [];
    const wikiCandidates: string[] = [];

    let dom: JSDOM;
    try {
      dom = new JSDOM(html, { url: baseUrl });
    } catch (error) {
      this.logger.warn(
        `product page parse failed: url=${baseUrl} reason=${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return { documents, wikiUrl: null };
    }

    const anchors = Array.from(dom.window.document.querySelectorAll('a[href]'));
    for (const anchor of anchors) {
      const href: string = (anchor.getAttribute('href') ?? '').trim();
      if (!href || href.startsWith('#') || href.startsWith('javascript:')) continue;

      let absolute: string;
      try {
        absolute = new URL(href, baseUrl).toString();
      } catch {
        continue;
      }
      if (!absolute.startsWith('http://') && !absolute.startsWith('https://')) continue;

      const text: string = (anchor.textContent ?? '').replace(/\s+/g, ' ').trim();

      if (
        WIKI_HOST_PATTERN.test(absolute) &&
        !WIKI_EXCLUDE_PATTERN.test(absolute) &&
        !wikiCandidates.includes(absolute)
      ) {
        wikiCandidates.push(absolute);
      }

      if (NOISE_TITLE_PATTERN.test(text) || GITHUB_BLOB_PATTERN.test(absolute)) continue;

      const isFile: boolean = DOC_FILE_PATTERN.test(absolute);
      const looksLike3d: boolean =
        MODEL_FILE_PATTERN.test(absolute) || MODEL_TITLE_PATTERN.test(text);
      const looksLikeDoc: boolean =
        isFile ||
        looksLike3d ||
        DATASHEET_PATTERN.test(text) ||
        MANUAL_PATTERN.test(text);
      if (!looksLikeDoc) continue;
      if (
        !isFile &&
        !looksLike3d &&
        !DATASHEET_PATTERN.test(text) &&
        !MANUAL_PATTERN.test(text)
      ) {
        continue;
      }

      const skuPdfMatch: RegExpMatchArray | null = absolute.match(SKU_PDF_PATTERN);
      const isSkuDatasheet: boolean =
        skuPdfMatch !== null && skuPdfMatch[1].toUpperCase() === sku.toUpperCase();

      const docKind: ProductDocKind = isSkuDatasheet
        ? 'datasheet'
        : classifyDoc(absolute, text);
      const fileName: string = absolute.split('/').pop() || absolute;
      const docTitle: string = isSkuDatasheet
        ? `产品规格书 ${sku}（PDF）`
        : docKind === 'model'
          ? `${text.slice(0, 60) || '3D 模型'}（${fileName}）`
          : text.slice(0, 160) || fileName;

      documents.push({ title: docTitle, url: absolute, kind: docKind });
    }

    return { documents, wikiUrl: this.pickWikiUrl(wikiCandidates, baseUrl, sku) };
  }

  private async fetchHtml(rawUrl: string): Promise<string | null> {
    try {
      const url: URL = assertFetchableUrl(rawUrl);
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
      try {
        const response: Response = await fetch(url, {
          redirect: 'follow',
          signal: controller.signal,
          headers: {
            'user-agent': BROWSER_UA,
            accept: 'text/html,application/xhtml+xml',
            'accept-language': 'en-US,en;q=0.9,zh-CN;q=0.8',
          },
        });
        if (!response.ok) return null;
        if (response.url) {
          assertFetchableUrl(response.url);
        }
        const text: string = await response.text();
        return text.slice(0, MAX_HTML_CHARS);
      } finally {
        clearTimeout(timer);
      }
    } catch (error) {
      this.logger.warn(
        `product page fetch failed: url=${rawUrl} reason=${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return null;
    }
  }
}
