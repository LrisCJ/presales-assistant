/** 客户索要图纸 / 开发资料时的资料查找：型号清单 + 商详链接 + 商详 Documents + GitHub 仓库文件 */

import { Inject, Injectable, Logger } from '@nestjs/common';
import { ilike, or, type SQL } from 'drizzle-orm';
import {
  DRIZZLE_DATABASE,
  type PostgresJsDatabase,
} from '@lark-apaas/fullstack-nestjs-core';

import { skuProducts } from '@server/database/schema';
import { ProductSpecService } from '@server/modules/sku/product-spec.service';
import type { PageDocument } from '@server/modules/sku/product-spec.service';
import {
  PRODUCT_DOC_KIND_LABELS,
  type AiContextDocLink,
  type AiContextFileLink,
  type ProductDocKind,
} from '@shared/api.interface';
import { normalizeMatchText } from '@shared/text-match';
import {
  extractBoardTokens,
  renderBoardLibraryContext,
  type BoardLibrarySection,
} from './board-library';
import { BoardLibraryService } from './board-library.service';

interface FinderProduct {
  sku: string;
  productName: string;
  productUrl: string | null;
  category: string;
}

const MAX_BOARD_PRODUCTS = 8;
const MAX_WHOLE_PRODUCTS = 10;
const MAX_PAGE_FETCH = 4;
const MAX_DOCS_PER_PRODUCT = 8;
const BOILERPLATE_PATTERN =
  /定制|项目|mer-group|alocity|quectel|intenseye|onsight|lixo|hello-robot|\baws\b/i;

const relevance = (product: FinderProduct, tokens: string[]): number => {
  const nameKey: string = normalizeMatchText(shortName(product.productName));
  let score: number = product.category === 'board' ? 10 : 0;
  tokens.forEach((token: string) => {
    const key: string = normalizeMatchText(token);
    if (key.length < 3) return;
    if (nameKey.startsWith(key)) score += 6;
    else if (nameKey.includes(key)) score += 3;
  });
  if (product.productUrl !== null) score += 1;
  return score;
};

const sortByRelevance = (
  items: FinderProduct[],
  tokens: string[],
): FinderProduct[] =>
  [...items].sort(
    (left: FinderProduct, right: FinderProduct) =>
      relevance(right, tokens) - relevance(left, tokens),
  );

const shortName = (name: string): string =>
  name.replace(/\s*[-–—|].*$/, '').trim();

const dedupeProducts = (items: FinderProduct[]): FinderProduct[] => {
  const seen: Set<string> = new Set<string>();
  const picked: FinderProduct[] = [];
  items.forEach((item: FinderProduct) => {
    const key: string = normalizeMatchText(shortName(item.productName));
    if (seen.has(key)) return;
    seen.add(key);
    picked.push(item);
  });
  return picked;
};

const renderProductLine = (product: FinderProduct): string => {
  const url: string =
    product.productUrl !== null ? ` 商详：${product.productUrl}` : ' 商详链接未登记';
  return `- ${product.productName}（SKU ${product.sku}）${url}`;
};

export interface DocFinderResult {
  text: string;
  links: AiContextDocLink[];
}

const EMPTY_RESULT: DocFinderResult = { text: '', links: [] };

@Injectable()
export class DocFinderService {
  private readonly logger = new Logger(DocFinderService.name);

  constructor(
    @Inject(DRIZZLE_DATABASE)
    private readonly db: PostgresJsDatabase,
    private readonly boardLibrary: BoardLibraryService,
    private readonly productSpec: ProductSpecService,
  ) {}

  /** 资料查找上下文；问题里没有任何型号 / 载板线索时返回空串 */
  async build(question: string, includeRepo: boolean): Promise<DocFinderResult> {
    const sections: BoardLibrarySection[] = includeRepo
      ? await this.boardLibrary.matchFromQuestion(question)
      : [];
    const tokens: string[] = this.collectTokens(question, sections);
    if (tokens.length === 0) return EMPTY_RESULT;

    const products: FinderProduct[] = sortByRelevance(
      await this.loadProducts(tokens),
      tokens,
    );
    const boardProducts: FinderProduct[] = products.filter(
      (item: FinderProduct) => item.category === 'board',
    );
    const wholeProducts: FinderProduct[] = products.filter(
      (item: FinderProduct) => item.category === 'whole',
    );
    if (sections.length === 0 && products.length === 0) return EMPTY_RESULT;

    const fetchTargets: FinderProduct[] = dedupeProducts(boardProducts).slice(
      0,
      MAX_PAGE_FETCH,
    );
    const pageDocuments = await this.loadPageDocuments(fetchTargets);
    const documentLines: string[] = pageDocuments.lines;
    const links: AiContextDocLink[] = this.buildLinks(
      boardProducts,
      wholeProducts,
      pageDocuments.files,
    );
    const boardContext: string = renderBoardLibraryContext(sections, []);

    const lines: string[] = ['【资料查找结果（客户要图纸 / 开发资料）】'];
    if (sections.length > 0) {
      const names: string[] = sections.map(
        (section: BoardLibrarySection) => section.board,
      );
      lines.push(`问题里提到的载板：${[...new Set<string>(names)].join('、')}`);
    }
    if (boardProducts.length > 0) {
      lines.push('一、对应载板型号与商详链接');
      dedupeProducts(boardProducts)
        .slice(0, MAX_BOARD_PRODUCTS)
        .forEach((product: FinderProduct) =>
          lines.push(renderProductLine(product)),
        );
    }
    if (wholeProducts.length > 0) {
      const named: FinderProduct[] = dedupeProducts(wholeProducts);
      lines.push('二、同系列整机型号（同一载板，客户选整机时可参考）');
      named
        .slice(0, MAX_WHOLE_PRODUCTS)
        .forEach((product: FinderProduct) =>
          lines.push(renderProductLine(product)),
        );
      if (named.length > MAX_WHOLE_PRODUCTS) {
        lines.push(`- 同系列另有 ${named.length - MAX_WHOLE_PRODUCTS} 个型号未逐条列出`);
      }
    }
    if (documentLines.length > 0) {
      lines.push('三、商详页 Documents 官方文件链接');
      documentLines.forEach((line: string) => lines.push(line));
    }
    if (boardContext.length > 0) {
      lines.push('四、GitHub 开源硬件仓库文件');
      lines.push(boardContext);
    }

    lines.push(
      '回答要求：',
      '1. 先按客户问的那个类型给结论（原理图 / 3D / PCB / 数据表 / 认证有没有），有就把文件名和 Markdown 链接直接列出来',
      '2. 每提一个型号，必须同时给出它的商详链接（上面「对应载板型号与商详链接」里的链接），不要只给 GitHub 仓库链接；型号写法为「产品名称（SKU 编号）」',
      '3. 客户没说具体型号、只写了系列或载板时，把上面匹配到的载板型号逐个给出，不要在没确认的情况下只答一个型号',
      '4. 某个型号在仓库里没有该类型文件（例如 A205 目录没有 Schematic），就明确说该型号没有公开的原理图，并给出它的商详链接与仓库目录链接，让客户能在目录里继续找',
      '5. 客户要做驱动与 BSP 开发时：说明 BSP 基于 NVIDIA Jetson Linux（JetPack / L4T 版本见设备【出厂固件】），我们可提供原理图、引脚描述与规格书；具体 BSP 定制与适配支持范围写「需向产品同事确认」',
      '6. 只使用上面出现的链接与文件名，不得编造仓库路径、文件名或商详链接',
    );
    this.logger.log(
      `doc finder: sections=${sections.length} tokens=${tokens.join(',')} products=${products.length}`,
    );
    return { text: lines.join('\n'), links };
  }

  private buildLinks(
    boardProducts: FinderProduct[],
    wholeProducts: FinderProduct[],
    filesBySku: Map<string, AiContextFileLink[]>,
  ): AiContextDocLink[] {
    const toLink = (
      product: FinderProduct,
      category: 'board' | 'whole',
    ): AiContextDocLink => ({
      productName: product.productName,
      sku: product.sku,
      productUrl: product.productUrl,
      category,
      files: filesBySku.get(product.sku) ?? [],
    });
    return [
      ...dedupeProducts(boardProducts)
        .slice(0, MAX_BOARD_PRODUCTS)
        .map((product: FinderProduct) => toLink(product, 'board')),
      ...dedupeProducts(wholeProducts)
        .slice(0, MAX_WHOLE_PRODUCTS)
        .map((product: FinderProduct) => toLink(product, 'whole')),
    ];
  }

  private collectTokens(
    question: string,
    sections: BoardLibrarySection[],
  ): string[] {
    const tokens: string[] = extractBoardTokens(question);
    sections.forEach((section: BoardLibrarySection) => {
      section.board
        .split(/\s+/)
        .filter((part: string) => /^[A-Za-z]?\d{3,4}[A-Za-z]?$/.test(part))
        .forEach((part: string) => tokens.push(part.toUpperCase()));
    });
    return [...new Set<string>(tokens)];
  }

  private async loadProducts(tokens: string[]): Promise<FinderProduct[]> {
    const conditions: SQL[] = tokens.map((token: string) =>
      ilike(skuProducts.productName, `%${token}%`),
    );
    const keyword: SQL | undefined = or(...conditions);
    if (keyword === undefined) return [];
    const rows = await this.db
      .select({
        sku: skuProducts.sku,
        productName: skuProducts.productName,
        productUrl: skuProducts.productUrl,
        category: skuProducts.productCategory,
      })
      .from(skuProducts)
      .where(keyword)
      .limit(80);
    return rows.filter(
      (row) =>
        !BOILERPLATE_PATTERN.test(row.productName) &&
        (row.category === 'board' || row.category === 'whole'),
    );
  }

  private async loadPageDocuments(products: FinderProduct[]): Promise<{
    lines: string[];
    files: Map<string, AiContextFileLink[]>;
  }> {
    const wanted: FinderProduct[] = products.filter(
      (product: FinderProduct) => product.productUrl !== null,
    );
    const results = await Promise.all(
      wanted.map(async (product: FinderProduct) => {
        try {
          const snapshot = await this.productSpec.loadPage(
            product.productUrl ?? '',
          );
          return { product, docs: snapshot.fetched ? snapshot.documents : [] };
        } catch (error) {
          this.logger.warn(
            `page documents failed: sku=${product.sku} ${String(error)}`,
          );
          return { product, docs: [] as PageDocument[] };
        }
      }),
    );

    const lines: string[] = [];
    const files: Map<string, AiContextFileLink[]> = new Map();
    results.forEach((item) => {
      if (item.docs.length === 0) {
        lines.push(
          `- ${item.product.productName}（SKU ${item.product.sku}）：商详页未解析到 Documents，请让客户在商详页 Documents 区查看`,
        );
        return;
      }
      lines.push(
        `- ${item.product.productName}（SKU ${item.product.sku}）：`,
      );
      const picked: PageDocument[] = item.docs.slice(0, MAX_DOCS_PER_PRODUCT);
      files.set(
        item.product.sku,
        picked.map((doc: PageDocument) => ({
          label: PRODUCT_DOC_KIND_LABELS[doc.kind as ProductDocKind],
          title: doc.title,
          url: doc.url,
        })),
      );
      picked.forEach((doc: PageDocument) => {
        const label: string = PRODUCT_DOC_KIND_LABELS[doc.kind as ProductDocKind];
        lines.push(`  - ${label}：${doc.title} ${doc.url}`);
      });
    });
    return { lines, files };
  }
}
