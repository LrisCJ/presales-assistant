import { Injectable, Logger } from '@nestjs/common';
import { JSDOM } from 'jsdom';

import type { ProductDocKind } from '@shared/api.interface';

import { fetchPageHtml } from './page-fetch';

const CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const FAILURE_TTL_MS = 60 * 1000;
const MAX_CACHE_ENTRIES = 120;
const MAX_SPEC_ROWS = 90;
const MAX_SPEC_LABEL_CHARS = 90;
const MAX_SPEC_VALUE_CHARS = 300;
const MAX_PART_LIST_ROWS = 40;
const MAX_DOCUMENTS = 20;

const SKU_TEXT_PATTERN = /SKU[^0-9A-Za-z]{0,4}([0-9]{6,14})/i;
const SKU_SHAPE_PATTERN = /^[A-Za-z]{0,2}\d{6,14}$/;
const HEADER_FIRST_CELL_PATTERN =
  /^(parameter|parameters|specification|specifications|item|feature|参数|项目|规格)$/i;
const FILE_PATTERN =
  /\.(pdf|zip|7z|rar|stp|step|stl|iges|igs|3mf|dxf|dwg|docx|xlsx)($|[?#])/i;
const MODEL_FILE_PATTERN = /\.(stp|step|stl|iges|igs|3mf|dxf|dwg)($|[?#])/i;
const DATASHEET_PATTERN = /datasheet|data\s*sheet|数据手册|规格书/i;
const MANUAL_PATTERN = /user\s*manual|操作手册|用户手册|说明书/i;
const WIKI_PATTERN = /wiki\.seeedstudio\.com/i;

export interface PageRow {
  /** 表内单单元格行作为分组标题，如 Carrier Board / I/O */
  group: string | null;
  cells: string[];
}

/** 规格表原始结构：header 非空表示首行是「产品列名」表头，需要按产品选列 */
export interface PageTable {
  header: string[];
  rows: PageRow[];
}

export interface PageSpecRow {
  label: string;
  value: string;
}

export interface PageDocument {
  title: string;
  url: string;
  kind: ProductDocKind;
}

export interface PagePrice {
  amount: number;
  currency: string;
}

export interface PageSnapshot {
  fetched: boolean;
  url: string;
  title: string | null;
  /** JSON-LD 里的产品名（通常是完整长标题） */
  productName: string | null;
  /** JSON-LD 里的 SKU */
  sku: string | null;
  /** 规格表（含表头与原始单元格，选列在 specsFor 里做） */
  tables: PageTable[];
  partList: string[];
  documents: PageDocument[];
  /** JSON-LD offers 里的价格；缺省表示页面没有可用报价 */
  price: PagePrice | null;
  /** 本次抓取时间（ISO），报价核对时用它判断快照新旧 */
  fetchedAt: string | null;
  failureReason: string | null;
}

interface CacheEntry {
  at: number;
  snapshot: PageSnapshot;
}

const clean = (value: string | null): string =>
  (value ?? '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();

/** 只取一行的直系单元格，避免嵌套表格把子表单元格算进来 */
const cellsOf = (row: Element): string[] =>
  Array.from(row.children)
    .filter((cell: Element) => /^(td|th)$/i.test(cell.tagName))
    .map((cell: Element) => clean(cell.textContent));

const normalizeName = (text: string): string =>
  text.toLowerCase().replace(/[^a-z0-9]+/g, '');

const readOfferPrice = (value: unknown): PagePrice | null => {
  const offers: unknown[] = Array.isArray(value) ? value : [value];
  let best: PagePrice | null = null;
  for (const item of offers) {
    if (!item || typeof item !== 'object') continue;
    const offer = item as Record<string, unknown>;
    const rawAmount: unknown = offer.price ?? offer.lowPrice ?? offer.highPrice;
    const amount: number =
      typeof rawAmount === 'number'
        ? rawAmount
        : Number.parseFloat(String(rawAmount ?? ''));
    const currency: string =
      typeof offer.priceCurrency === 'string'
        ? offer.priceCurrency.trim().toUpperCase()
        : '';
    if (!Number.isFinite(amount) || amount <= 0 || !currency) continue;
    if (!best || amount < best.amount) best = { amount, currency };
  }
  return best;
};

const collectProductLd = (
  node: unknown,
  out: { name: string | null; sku: string | null; price: PagePrice | null },
): void => {
  if (!node) return;
  if (Array.isArray(node)) {
    node.forEach((item: unknown) => collectProductLd(item, out));
    return;
  }
  if (typeof node !== 'object') return;
  const obj = node as Record<string, unknown>;
  const type: unknown = obj['@type'];
  const typeTexts: string[] = Array.isArray(type)
    ? type.filter((item: unknown): item is string => typeof item === 'string')
    : typeof type === 'string'
      ? [type]
      : [];
  const isProduct: boolean = typeTexts.some((item: string) => /product/i.test(item));

  if (isProduct) {
    const name: string | null =
      typeof obj.name === 'string' ? clean(obj.name) : null;
    const rawSku: unknown = obj.sku ?? obj.mpn ?? obj.gtin13;
    const sku: string | null = rawSku == null ? null : String(rawSku).trim();
    if (name && !out.name) out.name = name;
    if (sku && SKU_SHAPE_PATTERN.test(sku) && !out.sku) out.sku = sku;
    if (!out.price) out.price = readOfferPrice(obj.offers);
    return;
  }

  Object.values(obj).forEach((value: unknown) => collectProductLd(value, out));
};

const readProductLd = (
  document: Document,
): { name: string | null; sku: string | null; price: PagePrice | null } => {
  const out: {
    name: string | null;
    sku: string | null;
    price: PagePrice | null;
  } = {
    name: null,
    sku: null,
    price: null,
  };
  const scripts: Element[] = Array.from(
    document.querySelectorAll('script[type="application/ld+json"]'),
  );
  for (const script of scripts) {
    const body: string = (script.textContent ?? '').trim();
    if (!body) continue;
    try {
      collectProductLd(JSON.parse(body), out);
    } catch {
      continue;
    }
    if (out.name && out.sku) break;
  }
  return out;
};

const looksLikeHeader = (cells: string[]): boolean =>
  cells.length >= 3 &&
  (cells[0].length === 0 || HEADER_FIRST_CELL_PATTERN.test(cells[0]));

const readSection = (document: Document, ids: string[]): Element | null => {
  for (const id of ids) {
    const node: HTMLElement | null = document.getElementById(id);
    if (node) return node;
  }
  return null;
};

const readTables = (root: Element | Document): PageTable[] => {
  const tables: PageTable[] = [];
  root.querySelectorAll('table').forEach((table: Element) => {
    const rawRows: string[][] = Array.from(table.querySelectorAll('tr'))
      .map((row: Element) => cellsOf(row))
      .filter((cells: string[]) => cells.length > 0);
    if (rawRows.length < 2) return;

    const header: string[] = looksLikeHeader(rawRows[0]) ? rawRows[0] : [];
    const body: string[][] = header.length > 0 ? rawRows.slice(1) : rawRows;
    const rows: PageRow[] = [];
    let group: string | null = null;
    for (const cells of body) {
      if (cells.length === 1) {
        group = cells[0];
        continue;
      }
      rows.push({ group, cells });
    }
    if (rows.length === 0) return;
    tables.push({ header, rows });
  });
  return tables;
};

const readPartList = (document: Document): string[] => {
  const root: Element | null = document.getElementById('part-list');
  if (!root) return [];
  const items: string[] = [];
  const seen: Set<string> = new Set();
  root.querySelectorAll('li,tr').forEach((node: Element) => {
    const cells: string[] = node.tagName.toLowerCase() === 'tr'
      ? cellsOf(node)
      : [clean(node.textContent)];
    if (cells.length === 0) return;
    const name: string = cells[0];
    if (!name || name.length > MAX_SPEC_VALUE_CHARS) return;
    const qty: string =
      cells.length > 1 ? cells[cells.length - 1].replace(/^x\s*/i, '') : '';
    const line: string = qty ? `${name} × ${qty}` : name;
    if (seen.has(line)) return;
    seen.add(line);
    items.push(line);
  });
  return items.slice(0, MAX_PART_LIST_ROWS);
};

const classifyDocument = (url: string, title: string): ProductDocKind => {
  const haystack: string = `${title} ${url}`;
  if (DATASHEET_PATTERN.test(haystack)) return 'datasheet';
  if (MODEL_FILE_PATTERN.test(url)) return 'model';
  if (MANUAL_PATTERN.test(haystack)) return 'manual';
  if (WIKI_PATTERN.test(url)) return 'wiki';
  return 'other';
};

const readDocuments = (document: Document, baseUrl: string): PageDocument[] => {
  const root: Element | Document =
    readSection(document, ['documents']) ?? document;
  const documents: PageDocument[] = [];
  const seen: Set<string> = new Set();

  for (const anchor of Array.from(root.querySelectorAll('a[href]'))) {
    const href: string = (anchor.getAttribute('href') ?? '').trim();
    if (!href || href.startsWith('#') || href.startsWith('javascript:')) continue;
    let absolute: string;
    try {
      absolute = new URL(href, baseUrl).toString();
    } catch {
      continue;
    }
    if (!/^https?:/i.test(absolute) || !FILE_PATTERN.test(absolute)) continue;
    const key: string = absolute.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const title: string =
      clean(anchor.textContent) || (absolute.split('/').pop() ?? absolute);
    documents.push({
      title: title.slice(0, 120),
      url: absolute,
      kind: classifyDocument(absolute, title),
    });
    if (documents.length >= MAX_DOCUMENTS) break;
  }
  return documents;
};

const parseSnapshot = (
  html: string,
  url: string,
): Omit<PageSnapshot, 'fetched' | 'failureReason' | 'fetchedAt'> => {
  const dom: JSDOM = new JSDOM(html, { url });
  try {
    const document: Document = dom.window.document;
    const ld: {
      name: string | null;
      sku: string | null;
      price: PagePrice | null;
    } = readProductLd(document);
    const title: string | null = clean(document.title) || null;
    const specRoot: Element | Document =
      readSection(document, ['specification', 'hardware']) ?? document;
    const skuFallback: RegExpMatchArray | null = clean(
      document.body?.textContent ?? '',
    ).match(SKU_TEXT_PATTERN);

    return {
      url,
      title,
      productName: ld.name,
      sku: ld.sku ?? skuFallback?.[1] ?? null,
      tables: readTables(specRoot),
      partList: readPartList(document),
      documents: readDocuments(document, url),
      price: ld.price,
    };
  } finally {
    dom.window.close();
  }
};

/** 表头里找本产品对应的值列；-1 表示无法确定（按「label + 全部值」兜底） */
const findProductColumn = (
  header: string[],
  productName: string | null,
): number => {
  if (!productName) return -1;
  const target: string = normalizeName(productName);
  if (!target) return -1;

  let best: number = -1;
  let bestScore = 0;
  header.forEach((cell: string, index: number) => {
    const normalized: string = normalizeName(cell);
    if (!normalized) return;
    let score = 0;
    if (normalized === target) score = 3;
    else if (target.includes(normalized) || normalized.includes(target)) score = 2;
    if (score > bestScore) {
      bestScore = score;
      best = index;
    }
  });
  return best;
};

const pickRow = (
  cells: string[],
  hasHeader: boolean,
  column: number,
  tokens: string[],
): PageSpecRow | null => {
  if (cells.length < 2) return null;
  if (hasHeader) {
    if (column > 0 && cells.length > column) {
      const value: string = cells[column];
      return value ? { label: cells[0], value } : null;
    }
    if (cells.length === 2) return { label: cells[0], value: cells[1] };
    return { label: cells[0], value: cells.slice(1).join(' / ') };
  }
  if (cells.length === 2) {
    const matchesToken = (text: string): boolean =>
      tokens.some((token: string) => normalizeName(text).includes(token));
    // 行合并后变成「参数 / 本型号值」，第二格是另一型号的值，不能直接用
    if (tokens.length > 0 && !matchesToken(cells[1]) && matchesToken(cells[0])) {
      const parts: string[] = cells[0]
        .split('/')
        .map((part: string) => part.trim());
      if (parts.length === 2 && matchesToken(parts[1])) {
        return { label: parts[0], value: parts[1] };
      }
      return null;
    }
    return { label: cells[0], value: cells[1] };
  }
  if (tokens.length > 0) {
    const index: number = cells.findIndex(
      (cell: string, i: number) =>
        i > 0 &&
        tokens.some((token: string) => normalizeName(cell).includes(token)),
    );
    if (index > 0) {
      return { label: cells[0], value: cells[index] };
    }
  }
  // 「分组 / 参数 / 值」与「参数 / 型号1值 / 型号2值」两种结构：中间格含数字时当型号值
  if (cells.length >= 3 && /\d/.test(cells[1])) {
    return { label: cells[0], value: cells[1] };
  }
  return {
    label: cells.slice(0, -1).join(' / '),
    value: cells[cells.length - 1],
  };
};

/** 产品名里的型号（J4012）与容量（16GB）token，用于无表头多型号行选值 */
const productTokens = (productName: string | null): string[] => {
  if (!productName) return [];
  const tokens: string[] = [];
  for (const match of productName.matchAll(/[A-Za-z]{1,4}\d{3,4}/g)) {
    tokens.push(match[0].toLowerCase());
  }
  for (const match of productName.matchAll(/(\d{1,3})\s*GB/gi)) {
    tokens.push(`${match[1]}gb`);
  }
  return Array.from(new Set(tokens));
};

@Injectable()
export class ProductSpecService {
  private readonly logger = new Logger(ProductSpecService.name);
  private readonly cache: Map<string, CacheEntry> = new Map();

  /** 抓取并解析商详页（规格表 / Part List / Documents），同一 URL 在缓存期内不重复请求 */
  async loadPage(rawUrl: string): Promise<PageSnapshot> {
    const cached: CacheEntry | undefined = this.cache.get(rawUrl);
    if (cached) {
      const ttl: number = cached.snapshot.fetched ? CACHE_TTL_MS : FAILURE_TTL_MS;
      if (Date.now() - cached.at < ttl) return cached.snapshot;
    }

    const response = await fetchPageHtml(rawUrl);
    if (!response.ok || !response.html) {
      const failureReason: string =
        response.status > 0
          ? `HTTP ${response.status}`
          : response.failureReason ?? '无法访问';
      this.logger.warn(
        `product page unreadable: url=${rawUrl} reason=${failureReason}`,
      );
      const snapshot: PageSnapshot = {
        fetched: false,
        url: rawUrl,
        title: null,
        productName: null,
        sku: null,
        tables: [],
        partList: [],
        documents: [],
        price: null,
        fetchedAt: null,
        failureReason,
      };
      this.remember(rawUrl, snapshot);
      return snapshot;
    }

    const finalUrl: string = response.finalUrl || rawUrl;
    const parsed = parseSnapshot(response.html, finalUrl);
    const snapshot: PageSnapshot = {
      fetched: true,
      failureReason: null,
      ...parsed,
      fetchedAt: new Date().toISOString(),
    };
    this.remember(rawUrl, snapshot);
    return snapshot;
  }

  /** 按产品名选出该型号对应的规格行（多型号对比表不会把别的型号的值混进来） */
  specsFor(page: PageSnapshot, productName: string | null): PageSpecRow[] {
    const rows: PageSpecRow[] = [];
    const seenLabels: Set<string> = new Set();
    const seenPairs: Set<string> = new Set();
    const tokens: string[] = productTokens(productName);

    for (const table of page.tables) {
      const column: number = findProductColumn(table.header, productName);
      for (const row of table.rows) {
        const picked: PageSpecRow | null = pickRow(
          row.cells,
          table.header.length > 0,
          column,
          tokens,
        );
        if (!picked) continue;
        let label: string = picked.label.slice(0, MAX_SPEC_LABEL_CHARS);
        const value: string = picked.value.slice(0, MAX_SPEC_VALUE_CHARS);
        if (!label || !value) continue;
        if (seenLabels.has(label.toLowerCase()) && row.group) {
          label = `${row.group} / ${label}`.slice(0, MAX_SPEC_LABEL_CHARS);
        }
        const key: string = `${label}|${value}`;
        if (seenPairs.has(key)) continue;
        seenPairs.add(key);
        seenLabels.add(label.toLowerCase());
        rows.push({ label, value });
        if (rows.length >= MAX_SPEC_ROWS) return rows;
      }
    }
    return rows;
  }

  private remember(rawUrl: string, snapshot: PageSnapshot): void {
    if (this.cache.size >= MAX_CACHE_ENTRIES) {
      const oldest: string | undefined = this.cache.keys().next().value;
      if (oldest) this.cache.delete(oldest);
    }
    this.cache.set(rawUrl, { at: Date.now(), snapshot });
  }
}
