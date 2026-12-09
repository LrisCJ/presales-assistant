import { Injectable } from '@nestjs/common';

import { extractUrls } from '../rag/link-extractor';
import { ProductSpecService } from './product-spec.service';
import type { PageSnapshot } from './product-spec.service';

/** 只解析官方商详页（域名 + /xxx-p-123.html 形态），其它链接交给普通问答 */
const PRODUCT_HOST_PATTERN =
  /(^|\.)seeedstudio\.(com|com\.cn)$|(^|\.)seeed\.cc$/i;
const PRODUCT_PATH_PATTERN = /-p-\d+(?:\.html?[a-z]{0,3})?$/i;
const PRODUCT_PATH_SUFFIX = /(-p-\d+)\.html?[a-z]{0,3}$/i;
/** 无 -p-品号 的商详页：/reComputer-J601-Carrier-Board-for-...-T4000.html */
const PRODUCT_PAGE_SLUG_PATTERN = /^[a-z0-9][a-z0-9._-]*\.html?[a-z]{0,3}$/i;
/** 站点功能页不是商详页，别为它抓页面 */
const NON_PRODUCT_SLUG_PATTERN =
  /^(about|about[-_]?us|contact|contact[-_]?us|customer\w*|privacy|terms|blog|news|support|faq|search|catalogsearch|cart|checkout|login|register|account|sitemap|shipping|payment|warranty|returns?)([-_a-z0-9]*)$/i;
const MAX_NAME_CHARS = 60;
/** 标题第一段过短（如「Grove」）时不可作为产品名，改用 URL slug */
const MIN_TITLE_NAME_CHARS = 8;

export interface ProductLinkInfo {
  url: string;
  /** 页面标题里的短产品名，如 reComputer Super J3011 */
  productName: string | null;
  sku: string | null;
  /** 页面完整标题，用于核对 */
  title: string | null;
  fetched: boolean;
  failureReason: string | null;
}

/** 商家页链接容错：/xxx-p-123.htmlz 这类多带后缀或省略后缀的写法收敛成 .html */
const normalizeProductUrl = (url: string): string => {
  try {
    const parsed = new URL(url);
    parsed.pathname = parsed.pathname.replace(PRODUCT_PATH_SUFFIX, '$1.html');
    return parsed.toString();
  } catch {
    return url;
  }
};

const isProductPath = (pathname: string): boolean => {
  const last: string = pathname.split('/').filter(Boolean).pop() ?? '';
  if (PRODUCT_PATH_PATTERN.test(last)) return true;
  if (!PRODUCT_PAGE_SLUG_PATTERN.test(last)) return false;
  const slug: string = last.replace(/\.html?[a-z]{0,3}$/i, '');
  return slug.length >= 3 && !NON_PRODUCT_SLUG_PATTERN.test(slug);
};

const isProductPage = (url: string): boolean => {
  try {
    const parsed = new URL(url);
    return (
      PRODUCT_HOST_PATTERN.test(parsed.hostname) &&
      isProductPath(parsed.pathname)
    );
  } catch {
    return false;
  }
};

/** 商详页标题形如「产品名 - 规格描述」，短名取第一段 */
const shortProductName = (title: string | null): string | null => {
  if (!title) return null;
  const head: string = title.split(/\s+[-–—]\s+|\s*\|\s*/)[0].trim();
  if (head.length === 0) return null;
  return head.length > MAX_NAME_CHARS
    ? head.slice(0, MAX_NAME_CHARS).trim()
    : head;
};

/** 兜底：从 URL slug 还原产品名（/reComputer-Super-J3011-p-6444.html） */
const slugProductName = (url: string): string | null => {
  try {
    const segments: string[] = new URL(url).pathname.split('/').filter(Boolean);
    const last: string = segments[segments.length - 1] ?? '';
    const base: string = last
      .replace(/\.html?[a-z]{0,3}$/i, '')
      .replace(/-p-\d+$/i, '')
      .replace(/[-_]+/g, ' ')
      .trim();
    return base.length > 2 ? base : null;
  } catch {
    return null;
  }
};

@Injectable()
export class ProductLinkService {
  constructor(private readonly productSpecService: ProductSpecService) {}

  /** 问题里带官方商详链接时，解析出该页的产品名与 SKU；没有链接返回 null */
  async resolve(question: string): Promise<ProductLinkInfo | null> {
    const found: string | undefined = extractUrls(question).find(
      (item: string) => isProductPage(item),
    );
    if (!found) return null;
    const url: string = normalizeProductUrl(found);

    const page: PageSnapshot = await this.productSpecService.loadPage(url);
    if (!page.fetched) {
      return {
        url,
        productName: null,
        sku: null,
        title: null,
        fetched: false,
        failureReason: page.failureReason,
      };
    }

    const title: string | null = page.productName ?? page.title;
    const fromTitle: string | null = shortProductName(title);
    const fromSlug: string | null = slugProductName(page.url || url);
    return {
      url,
      productName:
        fromTitle && fromTitle.length >= MIN_TITLE_NAME_CHARS
          ? fromTitle
          : fromSlug ?? fromTitle,
      sku: page.sku,
      title,
      fetched: true,
      failureReason: null,
    };
  }
}
