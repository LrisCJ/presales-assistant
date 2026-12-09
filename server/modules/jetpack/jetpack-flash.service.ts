import { Injectable, Logger } from '@nestjs/common';

import type {
  JetpackFlashSupport,
  JetpackFlashVersion,
  SkuProduct,
} from '@shared/api.interface';
import { extractIdentifiers } from '../rag/text-segmenter';
import { PageIndexService, type IndexedPage } from '../pages/page-index.service';

const WIKI_SITEMAP_URL = 'https://wiki.seeedstudio.com/sitemap.xml';
const WIKI_BASE = 'https://wiki.seeedstudio.com/';
const SITEMAP_TTL_MS = 12 * 60 * 60 * 1000;
const SITEMAP_TIMEOUT_MS = 15000;
const PAGE_FETCH_BUDGET_MS = 18000;
const MAX_CANDIDATES = 6;
const FLASH_SECTION_CHARS = 9000;
const MAX_EVIDENCE_ROWS = 6;

/** 提问涉及刷写/升级/支持某个版本（用户常只写数字，如「可以刷成 6.2 的吗」） */
const FLASH_INTENT_PATTERN =
  /(刷写|刷机|刷成|刷到|烧录|烧写|烧成|升级|降级|降回|更新到|装成|安装|支持|兼容|可以|能不能|能否|有没有|jet\s*pack|jp\s*\d|l4t|固件|系统版本|flash|upgrade|downgrade)/i;
const VERSION_PATTERN = /(?:jet\s*pack\s*|jp\s*)?[vV]?([56]\.\d(?:\.\d)?)/i;
const L4T_PATTERN = /l4t\s*[vV]?(\d+\.\d+(?:\.\d+)?)/i;

/** L4T → JetPack 版本对照（wiki 表格按 JetPack 版本列） */
const L4T_TO_JETPACK: Record<string, string> = {
  '36.4': '6.2',
  '36.3': '6.1',
  '36.2': '6.0',
  '35.6': '5.1.4',
  '35.5': '5.1.3',
  '35.4': '5.1.2',
  '35.3': '5.1.1',
};

const MODULE_PATTERN = /(orin\s*(?:nano|nx)|xavier\s*nx|agx\s*orin|jetson\s*thor|thor)\s*\d+\s*gb/i;
const VERSION_CELL_PATTERN = /^(?:jet\s*pack\s*|jp\s*)?[vV]?([56]\.\d(?:\.\d)?)$/i;
const SECTION_PATTERN = /flash\s*jet\s*pack/i;
const PRODUCT_URL_PATTERN =
  /(recomputer|reserver|rebot|lumeo|reterminal|sensecap|jetson|recomputer-jetson|recomputer_)/i;
const NOISE_TOKEN = new Set([
  'with',
  'without',
  'and',
  'the',
  'for',
  'intelligent',
  'edge',
  'computer',
  'ai',
  'power',
  'adapter',
  'bundle',
  'kit',
  'series',
]);
/** 产品系列词：命中说明 wiki 页覆盖该系列 */
const SERIES_TOKENS = [
  'mini',
  'super',
  'industrial',
  'robotics',
  'classic',
  'reserver',
  'lumeo',
  'reterminal',
  'sensecap',
];
/** 与产品刷写无关的页面类型 */
const PAGE_NOISE_PATTERN =
  /(migrate|backup|restore|tutorial|faq|forum|compare|_vs_|-vs-|blog|datasheet|certificate|carrier|flash_jetpack_to_selected)/i;

interface ParsedFlashTable {
  sectionTitle: string;
  versions: JetpackFlashVersion[];
  evidence: string[];
}

/**
 * 产品是否属于支持 Super 模式的系列（Super 与 Mini）。
 * 产品名里的「Super Mode NOT Supported」不算 Super 机型。
 */
function productSupportsSuper(product: SkuProduct): boolean {
  const name: string = stripMarks(product.productName).toLowerCase();
  const notSupported: boolean = /(not|no)\s*support|不支持/.test(name);
  const hasSuper: boolean = /(?:^|[^a-z])super(?:[^a-z]|$)/.test(name);
  const hasMini: boolean = /(?:^|[^a-z])mini(?:[^a-z]|$)/.test(name);
  if (hasSuper && !notSupported) return true;
  return hasMini;
}

function stripMarks(value: string): string {
  return value.replace(/[®™©]/g, ' ').replace(/[\u200b-\u200d\ufeff]/g, '');
}

function normalizeModule(value: string): string {
  return stripMarks(value).toLowerCase().replace(/[\s_]+/g, ' ').trim();
}

function normalizeVersion(value: string): string {
  return value.trim().replace(/^[vV]/, '');
}

/** 从产品名识别模组，如「Orin Nano 8GB」 */
export function detectModule(productName: string): string | null {
  const cleaned = stripMarks(productName).replace(/Jetson\s*/i, 'Jetson ');
  const matched = cleaned.match(MODULE_PATTERN);
  if (!matched) return null;
  const model = matched[1].replace(/\s+/g, ' ').trim();
  const gb = matched[0].match(/(\d+)\s*GB/i);
  const label = model
    .split(' ')
    .map((part: string) =>
      part.length <= 3 ? part.toUpperCase() : part.charAt(0).toUpperCase() + part.slice(1),
    )
    .join(' ');
  return gb ? `${label} ${gb[1]}GB` : label;
}

/**
 * 判断问题是否在问「能不能刷/升级到某个 JetPack 版本」。
 * 返回归一化后的 JetPack 版本号；不涉及则返回 null。
 */
export function detectAskedVersion(question: string): string | null {
  if (!FLASH_INTENT_PATTERN.test(question)) return null;

  const l4t = question.match(L4T_PATTERN);
  if (l4t) {
    const key = l4t[1].split('.').slice(0, 2).join('.');
    return L4T_TO_JETPACK[key] ?? null;
  }

  // 售前语境里的「6.2 / 5.1.3」即 JetPack 版本，不要求用户写出 JetPack 字样
  const matched = question.match(VERSION_PATTERN);
  return matched ? normalizeVersion(matched[1]) : null;
}

@Injectable()
export class JetpackFlashService {
  private readonly logger = new Logger(JetpackFlashService.name);
  private sitemapCache: { urls: string[]; fetchedAt: number } | null = null;

  constructor(private readonly pageIndexService: PageIndexService) {}

  /**
   * 按「产品 wiki → Flash JetPack 章节 → 版本表」核对某个 JetPack 版本是否提供刷写包。
   * 定位不到 wiki 页或解析不出版本表时返回 null，由调用方降级到常规检索。
   */
  async check(product: SkuProduct, askedVersion: string): Promise<JetpackFlashSupport | null> {
    const module: string | null = detectModule(product.productName);
    const page: IndexedPage | null = await this.findFlashPage(product);
    if (!page) return null;

    const table: ParsedFlashTable | null = this.parseFlashTable(page);
    if (!table || table.versions.length === 0) return null;

    const asked: string = normalizeVersion(askedVersion);
    const availableVersions: string[] = table.versions.map(
      (item: JetpackFlashVersion) => item.version,
    );
    const hit: JetpackFlashVersion | undefined = table.versions.find(
      (item: JetpackFlashVersion) => versionsMatch(item.version, asked),
    );

    let supported: boolean = false;
    if (hit) {
      if (!module) {
        supported = true;
      } else {
        supported = hit.modules.some(
          (item: string) => normalizeModule(item) === normalizeModule(module),
        );
        // 表格未列模组（只有版本号）时不做否定判定
        if (!supported && hit.modules.length === 0) supported = true;
      }
    }

    return {
      askedVersion: asked,
      module,
      supported,
      availableVersions,
      versions: table.versions,
      wikiUrl: page.page.url,
      wikiTitle: page.page.title,
      sectionTitle: table.sectionTitle,
      evidence: table.evidence,
    };
  }

  private async findFlashPage(product: SkuProduct): Promise<IndexedPage | null> {
    const candidates: string[] = await this.buildCandidates(product);
    const allowSuper: boolean = productSupportsSuper(product);
    const startedAt: number = Date.now();
    const modelTokens: string[] = extractIdentifiers(product.productName).map((item: string) =>
      item.toLowerCase(),
    );

    for (const url of candidates) {
      if (Date.now() - startedAt > PAGE_FETCH_BUDGET_MS) {
        this.logger.warn(`jetpack flash page budget exceeded, candidates=${candidates.length}`);
        break;
      }
      // 非 Super 机型不引用 Super 页面（商详与 sitemap 会推荐 Super Wiki）
      if (!allowSuper && /super/i.test(url)) {
        this.logger.warn(`jetpack flash page skipped (super wiki for non-super product): ${url}`);
        continue;
      }

      try {
        const page: IndexedPage | null = await this.pageIndexService.getOrFetch(url);
        if (!page) continue;

        const text: string = page.page.text;
        if (!SECTION_PATTERN.test(text)) continue;

        const lower: string = text.toLowerCase();
        const modelHit: boolean = modelTokens.some((token: string) => lower.includes(token));
        if (modelHit) return page;

        this.logger.warn(`jetpack flash page has section but no model token: ${url}`);
      } catch (error) {
        this.logger.warn(
          `jetpack flash page unreadable: ${url} reason=${
            error instanceof Error ? error.message : String(error)
          }`,
        );
      }
    }

    return null;
  }

  private async buildCandidates(product: SkuProduct): Promise<string[]> {
    const candidates: string[] = [];
    const seen: Set<string> = new Set();
    const allowSuper: boolean = productSupportsSuper(product);

    const push = (url: string | null): void => {
      if (!url) return;
      const normalized: string = url.split('#')[0];
      if (!normalized.startsWith(WIKI_BASE)) return;
      if (!allowSuper && /super/i.test(normalized)) return;
      if (seen.has(normalized)) return;
      seen.add(normalized);
      candidates.push(normalized);
    };

    push(product.wikiUrl);

    const urls: string[] = await this.loadSitemapUrls();
    const tokens: string[] = this.productTokens(product);
    const modelTokens: string[] = extractIdentifiers(product.productName).map((item: string) =>
      item.toLowerCase(),
    );

    const ranked: { url: string; score: number }[] = [];
    const seriesInProduct: string[] = SERIES_TOKENS.filter((token: string) =>
      tokens.includes(token),
    );

    for (const url of urls) {
      const slug: string = url.toLowerCase();
      if (!allowSuper && /super/i.test(slug)) continue;
      let score = 0;
      for (const token of modelTokens) {
        if (slug.includes(token)) score += 6;
      }
      for (const series of seriesInProduct) {
        if (slug.includes(series)) score += 4;
      }
      for (const token of tokens) {
        if (slug.includes(token)) score += 1;
      }
      if (/getting[_-]started/.test(slug)) score += 3;
      if (PAGE_NOISE_PATTERN.test(slug)) score -= 5;
      if (score >= 4) ranked.push({ url, score });
    }

    ranked.sort((a: { score: number }, b: { score: number }) => b.score - a.score);
    for (const item of ranked.slice(0, MAX_CANDIDATES)) {
      push(item.url);
    }

    return candidates;
  }

  private productTokens(product: SkuProduct): string[] {
    const cleaned: string = stripMarks(product.productName).toLowerCase();
    const tokens: string[] = cleaned
      .split(/[^a-z0-9]+/)
      .filter((item: string) => item.length >= 3 && !NOISE_TOKEN.has(item));
    const fromLine: string = (product.productLine ?? '').toLowerCase().trim();
    return fromLine && !tokens.includes(fromLine) ? [...tokens, fromLine] : tokens;
  }

  private async loadSitemapUrls(): Promise<string[]> {
    const now: number = Date.now();
    if (this.sitemapCache && now - this.sitemapCache.fetchedAt < SITEMAP_TTL_MS) {
      return this.sitemapCache.urls;
    }

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), SITEMAP_TIMEOUT_MS);
      const response = await fetch(WIKI_SITEMAP_URL, {
        signal: controller.signal,
        headers: {
          'user-agent':
            'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
        },
      });
      clearTimeout(timer);
      if (!response.ok) throw new Error(`status ${response.status}`);

      const xml: string = await response.text();
      const urls: string[] = [];
      for (const matched of xml.matchAll(/<loc>([^<]+)<\/loc>/g)) {
        const url: string = matched[1].trim();
        if (!url.startsWith(WIKI_BASE)) continue;
        if (/\/(tags|category|search|blog)\//.test(url)) continue;
        if (!PRODUCT_URL_PATTERN.test(url)) continue;
        urls.push(url.split('#')[0]);
      }

      this.sitemapCache = { urls, fetchedAt: now };
      return urls;
    } catch (error) {
      this.logger.warn(
        `wiki sitemap load failed: reason=${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return this.sitemapCache?.urls ?? [];
    }
  }

  private parseFlashTable(page: IndexedPage): ParsedFlashTable | null {
    const text: string = page.page.text;
    const sectionMatch: RegExpMatchArray | null = text.match(/(Flash\s*Jet\s*Pack[^\n]*)/i);
    const sectionTitle: string = sectionMatch ? sectionMatch[1].trim() : 'Flash JetPack';

    // 网页抽取会把表格块整体前置，不能按章节位置切片，只按「版本 + 模组」行结构识别
    const modulesByVersion: Map<string, string[]> = new Map();
    const evidence: string[] = [];
    let currentVersion: string | null = null;

    for (const rawLine of text.split('\n')) {
      const line: string = rawLine.trim();
      if (!line || !line.includes('|')) continue;

      const cells: string[] = line
        .split('|')
        .map((cell: string) => stripMarks(cell).trim())
        .filter((cell: string) => cell.length > 0);
      if (cells.length < 2) continue;

      const head: string = cells[0] ?? '';
      const headVersion: RegExpMatchArray | null = head.match(VERSION_CELL_PATTERN);
      if (headVersion) {
        currentVersion = normalizeVersion(headVersion[1]);
      } else if (!currentVersion) {
        continue;
      }

      const moduleCell: string | undefined = cells.find((cell: string) =>
        MODULE_PATTERN.test(cell),
      );
      if (!moduleCell || !currentVersion) continue;

      const modules: string[] = modulesByVersion.get(currentVersion) ?? [];
      const label: string = moduleCell.replace(/\s+/g, ' ').trim();
      if (!modules.some((item: string) => normalizeModule(item) === normalizeModule(label))) {
        modules.push(label);
      }
      modulesByVersion.set(currentVersion, modules);

      if (evidence.length < MAX_EVIDENCE_ROWS && headVersion) {
        evidence.push(line.slice(0, 240));
      }
    }

    if (modulesByVersion.size === 0) {
      this.logger.warn(
        `jetpack flash table parse empty: url=${page.page.url} textLen=${text.length} hasSection=${SECTION_PATTERN.test(text)}`,
      );
      return null;
    }

    const versions: JetpackFlashVersion[] = [...modulesByVersion.entries()].map(
      (entry: [string, string[]]) => ({ version: entry[0], modules: entry[1] }),
    );

    return { sectionTitle, versions, evidence };
  }
}

function versionsMatch(available: string, asked: string): boolean {
  const left: string = normalizeVersion(available);
  const right: string = normalizeVersion(asked);
  if (left === right) return true;
  return left.startsWith(`${right}.`) || right.startsWith(`${left}.`);
}
