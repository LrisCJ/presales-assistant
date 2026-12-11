import { Injectable, Logger } from '@nestjs/common';

import type {
  AiContextProduct,
  ProductDocument,
  ProductFlashInfo,
  SkuProduct,
} from '@shared/api.interface';
import { PRODUCT_DOC_KIND_LABELS } from '@shared/api.interface';

import { ProductDocService } from '../sku/product-doc.service';
import { ProductLinkService } from '../sku/product-link.service';
import type { ProductLinkInfo } from '../sku/product-link.service';
import type { PageSnapshot, PageSpecRow } from '../sku/product-spec.service';
import { ProductSpecService } from '../sku/product-spec.service';
import { SkuService } from '../sku/sku.service';

/** 模型参数类问题：需要商详页 Specification 原文（算力 / 网口 / 4G / SIM / 供电等） */
const SPEC_INTENT_PATTERN =
  /供电|电源|电压|功耗|功率|适配器|接口|端口|串口|网口|网卡|无线|蓝牙|wifi|wi-fi|wlan|驱动|driver|引脚|针脚|尺寸|重量|规格|参数|温度|散热|存储|内存|算力|tops|usb|hdmi|csi|can|uart|rj45|poe|power|port|4g|5g|lte|sim|ssd|emmc|nvme|jetpack|l4t|ubuntu|乌班图|系统版本|操作系统|系统镜像|刷机/i;

/** 出货类问题：需要商详页 Part List（随货清单） */
const PACKING_INTENT_PATTERN =
  /出货|随货|包装|清单|开箱|随附|附带|带不?带|带没带|配件|含不?含|包含|packing|part\s*list|in\s*(the\s*)?box/i;

/** 文档类问题：需要商详页 / Wiki 的 Documents 区文件链接 */
const DOC_INTENT_PATTERN =
  /数据手册|规格书|手册|说明书|文档|资料|datasheet|data\s*sheet|user\s*manual|pdf|wiki|3d|三维|step|stp|stl|模型|图纸|结构图|尺寸图|原理图|schematic|dxf|机械图|丝印/i;

const DOC_KIND_PRIORITY: Record<ProductDocument['kind'], number> = {
  datasheet: 0,
  model: 1,
  manual: 2,
  wiki: 3,
  other: 4,
};

const MAX_PRODUCTS = 2;
const MAX_INLINE_DOCS = 10;

/** 认证证书类文件与参数/图纸问题无关，排在最后 */
const CERTIFICATE_PATTERN = /-(CE|FCC|KC|ROHS|UKDOC|EUDOC|REACH)\.pdf$/i;

export interface LinkPageSnapshot {
  url: string;
  productName: string | null;
  sku: string | null;
  title: string | null;
  specRows: PageSpecRow[];
  partList: string[];
  documents: ProductDocument[];
}

export interface ProductContextResult {
  text: string;
  products: AiContextProduct[];
  /** 是否按 SKU / 产品名精确匹配到目录中的产品 */
  matched: boolean;
  /** 问题里是否带了可读取的官方商详链接 */
  linkResolved: boolean;
  /** 链接页解析出的产品名（未收录进目录时用于收敛资料） */
  linkProductName: string | null;
  /** 链接页原文快照，供资料库未收录时登记待审核资料 */
  linkSnapshot: LinkPageSnapshot | null;
}

const orderDocuments = (documents: ProductDocument[]): ProductDocument[] =>
  [...documents].sort((a: ProductDocument, b: ProductDocument) => {
    const byKind: number =
      DOC_KIND_PRIORITY[a.kind] - DOC_KIND_PRIORITY[b.kind];
    if (byKind !== 0) return byKind;
    return (
      (CERTIFICATE_PATTERN.test(a.url) ? 1 : 0) -
      (CERTIFICATE_PATTERN.test(b.url) ? 1 : 0)
    );
  });

/** dxf/dwg 是二维机械图，不要当成 3D 模型报给客户 */
const documentLabel = (doc: ProductDocument): string => {
  if (/\.(dxf|dwg)(\?|#|$)/i.test(doc.url)) return '机械图（DXF/DWG）';
  return PRODUCT_DOC_KIND_LABELS[doc.kind];
};

const dedupeDocuments = (documents: ProductDocument[]): ProductDocument[] => {
  const seen: Set<string> = new Set();
  const result: ProductDocument[] = [];
  for (const doc of documents) {
    const key: string = doc.url.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(doc);
  }
  return result;
};

const toProductDocument = (doc: {
  title: string;
  url: string;
  kind: ProductDocument['kind'];
}): ProductDocument => ({ title: doc.title, url: doc.url, kind: doc.kind });

const wordsOf = (text: string): string[] => text.toLowerCase().match(/[a-z]{4,}/g) ?? [];

/** 商详页标题与产品名共用一个英文词，才认为链接指向该产品 */
const titleMatchesProduct = (title: string, productName: string): boolean => {
  const nameWords: Set<string> = new Set(wordsOf(productName));
  return wordsOf(title).some((word: string) => nameWords.has(word));
};

const renderSpecRows = (
  specs: PageSpecRow[],
  productName: string | null,
): string[] => {
  if (specs.length === 0) return [];
  const lines: string[] = [
    `【商详页规格】以下摘自该产品商详页 Specification${
      productName ? `（产品列：${productName}）` : ''
    }；页面未出现的参数视为未标注，不要推测，也不要拿同系列其它型号的参数替代：`,
  ];
  for (const row of specs) lines.push(`- ${row.label}：${row.value}`);
  return lines;
};

const renderPartList = (partList: string[]): string[] => {
  if (partList.length === 0) return [];
  return [
    '【出货清单】以下摘自同一商详页的 Part List（出厂包装内容）；清单未列出的配件视为不随货发出，回答「出货带不带 XX」时以此为准：',
    ...partList.map((item: string) => `- ${item}`),
  ];
};

const renderDocuments = (
  documents: ProductDocument[],
  queried: boolean,
): string[] => {
  if (documents.length > 0) {
    return [
      '【可用文档】以下文件来自该产品的 Documents 区，可直接提供给客户：',
      ...documents
        .slice(0, MAX_INLINE_DOCS)
        .map(
          (doc: ProductDocument) =>
            `- ${documentLabel(doc)}：${doc.title} - ${doc.url}`,
        ),
    ];
  }
  if (queried) {
    return [
      '【可用文档】本次未从商详页与 Wiki 解析到文档链接，需引导客户到商详页 Documents 区下载',
    ];
  }
  return [];
};

interface RenderInput {
  product: AiContextProduct;
  matched: SkuProduct;
  page: PageSnapshot | null;
  pageUrl: string;
  specs: PageSpecRow[];
  documentsQueried: boolean;
  documents: ProductDocument[];
  link: ProductLinkInfo | null;
}

const renderProductForAi = (input: RenderInput): string => {
  const { product, matched, page, pageUrl, specs, documents, documentsQueried, link } =
    input;
  const lines: string[] = [];

  if (link && link.sku && product.sku.toUpperCase() === link.sku.toUpperCase()) {
    lines.push(
      `【链接识别】客户问题里的链接 ${link.url} 指向 ${product.productName}（SKU ${product.sku}），以下按客户直接询问该 SKU 处理`,
    );
  }
  lines.push(
    `【SKU 识别】${product.sku} → ${product.productName}（SKU ${product.sku}）`,
  );
  if (product.productUrl) lines.push(`【商详页】${product.productUrl}`);
  if (product.wikiUrl) lines.push(`【Wiki】${product.wikiUrl}`);

  if (!page || !page.fetched) {
    if (pageUrl) {
      lines.push(
        `【商详页状态】${pageUrl} 当前无法读取（${
          page?.failureReason ?? '未知原因'
        }）：该链接可能已失效或限制访问，不要把它当作可正常打开的链接提供给客户，也不要猜测页面上的参数，改为让客户按型号在官网搜索商详页`,
      );
    }
  } else {
    lines.push(...renderSpecRows(specs, product.productName));
    lines.push(...renderPartList(page.partList));
    if (page.title && !titleMatchesProduct(page.title, product.productName)) {
      lines.push(
        '【链接提示】商详页标题与产品名不完全一致，可能指向同系列其它型号，引用前需仔细核对',
      );
    }
  }

  lines.push(...renderDocuments(documents, documentsQueried));

  const flash: ProductFlashInfo | null = product.flash;
  if (flash) {
    const date: string = flash.imageDate
      ? `（出厂日期 ${flash.imageDate.slice(0, 10)}）`
      : '';
    lines.push(
      `【出厂固件】JetPack ${flash.jetpackVersion ?? '未记录'}｜L4T ${
        flash.l4tVersion ?? '未记录'
      }｜镜像 ${flash.flashScript ?? flash.flashImage ?? '未记录'}${date}`,
    );
    if (flash.currentStatus) lines.push(`【固件配置状态】${flash.currentStatus}`);
    if (product.flashCount > 1) {
      lines.push(
        `【固件记录数】该 SKU 共 ${product.flashCount} 条固件记录，以上为最新一条`,
      );
    }
  } else if (matched.productCategory === 'accessory') {
    lines.push('【出厂固件】该 SKU 为配件 / 原厂套件，无 Seeed 出厂整机镜像');
  } else {
    lines.push('【出厂固件】固件看板未登记该 SKU 的出厂镜像，需向产品同事确认');
  }

  return lines.join('\n');
};

@Injectable()
export class ProductContextService {
  private readonly logger = new Logger(ProductContextService.name);

  constructor(
    private readonly skuService: SkuService,
    private readonly productDocService: ProductDocService,
    private readonly productSpecService: ProductSpecService,
    private readonly productLinkService: ProductLinkService,
  ) {}

  /** 从问题里识别 SKU / 型号（优先按商详链接解析出的产品），拼出产品、商详页规格、出货清单、文档与出厂固件上下文 */
  async build(question: string): Promise<ProductContextResult> {
    const link: ProductLinkInfo | null = await this.safeLink(question);
    const matches: SkuProduct[] = await this.resolveProducts(question, link);

    if (matches.length === 0) {
      if (link) return this.buildFromLinkPage(question, link);
      return { text: '', products: [], matched: false, linkResolved: false, linkProductName: null, linkSnapshot: null };
    }

    const documentsQueried: boolean = DOC_INTENT_PATTERN.test(question);
    const specQueried: boolean =
      documentsQueried ||
      SPEC_INTENT_PATTERN.test(question) ||
      PACKING_INTENT_PATTERN.test(question);
    const wantSpecs: boolean = link !== null || specQueried;
    const texts: string[] = [];
    const products: AiContextProduct[] = [];
    let linkSnapshot: LinkPageSnapshot | null = null;

    for (const matched of matches.slice(0, MAX_PRODUCTS)) {
      const flashes: ProductFlashInfo[] = await this.safeFlashes(matched.sku);
      const pageUrl: string = link?.url ?? matched.productUrl ?? '';
      const page: PageSnapshot | null = pageUrl
        ? await this.safePage(pageUrl)
        : null;
      const specs: PageSpecRow[] =
        wantSpecs && page && page.fetched
          ? this.productSpecService.specsFor(page, matched.productName)
          : [];
      const loaded: { documents: ProductDocument[]; wikiUrl: string | null } =
        documentsQueried
          ? await this.safeDocuments(matched)
          : { documents: [], wikiUrl: matched.wikiUrl };
      const pageDocuments: ProductDocument[] =
        documentsQueried && page && page.fetched
          ? page.documents.map(toProductDocument)
          : [];
      const documents: ProductDocument[] = orderDocuments(
        dedupeDocuments([...pageDocuments, ...loaded.documents]),
      );

      const product: AiContextProduct = {
        sku: matched.sku,
        productName: matched.productName,
        productUrl: matched.productUrl,
        wikiUrl: loaded.wikiUrl,
        documents,
        specLines: specs.map(
          (row: PageSpecRow) => `- ${row.label}：${row.value}`,
        ),
        flash: flashes[0] ?? null,
        flashCount: flashes.length,
      };
      products.push(product);
      if (
        linkSnapshot === null &&
        link !== null &&
        page !== null &&
        page.fetched
      ) {
        linkSnapshot = {
          url: link.url,
          productName: link.productName,
          sku: link.sku,
          title: page.title,
          specRows: specs,
          partList: page.partList,
          documents: page.documents.map(toProductDocument),
        };
      }
      texts.push(
        renderProductForAi({
          product,
          matched,
          page,
          pageUrl,
          specs,
          documentsQueried,
          documents,
          link,
        }),
      );
    }

    return {
      text: texts.join('\n\n'),
      products,
      matched: true,
      linkResolved: link !== null,
      linkProductName: link?.productName ?? null,
      linkSnapshot,
    };
  }

  /** 链接指向的产品不在 SKU 目录时，仍用该页原文回答参数 / 出货 / 资料类问题 */
  private async buildFromLinkPage(
    question: string,
    link: ProductLinkInfo,
  ): Promise<ProductContextResult> {
    const target: string = `${link.productName ?? '该产品'}${
      link.sku ? `（SKU ${link.sku}）` : ''
    }`;
    const lines: string[] = [
      `【链接识别】客户问题里的链接 ${link.url} 指向 ${target}`,
    ];

    if (!link.fetched) {
      lines.push(
        `【链接状态】该链接当前无法读取（${
          link.failureReason ?? '未知原因'
        }），不要断言链接里的产品与参数，改为请客户提供型号或 SKU`,
      );
      return {
        text: lines.join('\n'),
        products: [],
        matched: false,
        linkResolved: false,
        linkProductName: link.productName,
        linkSnapshot: null,
      };
    }

    const page: PageSnapshot = await this.safePage(link.url);
    if (!page.fetched) {
      lines.push(
        `【链接状态】该链接当前无法读取（${
          page.failureReason ?? '未知原因'
        }），不要断言链接里的产品与参数，改为请客户提供型号或 SKU`,
      );
      return {
        text: lines.join('\n'),
        products: [],
        matched: false,
        linkResolved: false,
        linkProductName: link.productName,
        linkSnapshot: null,
      };
    }

    lines.push(
      [
        '【链接产品作答规则】该型号尚未收录进资料库，但链接商详页可以正常读取，请按以下规则作答：',
        '- 直接用下文【商详页规格】【出货清单】【可用文档】的原文回答客户问题，不要因为资料库未收录而拒答',
        '- 不得用同系列其它型号的参数替代',
        '- 页面没有的信息（出厂固件 / 价格 / 交期等）写「需向产品同事确认」',
        '- 回答末尾补一句：该型号资料尚未入库，已提交资料审核，后续可直接问',
      ].join('\n'),
    );
    const specs: PageSpecRow[] = this.productSpecService.specsFor(
      page,
      link.productName,
    );
    const documentsQueried: boolean = DOC_INTENT_PATTERN.test(question);
    const documents: ProductDocument[] = documentsQueried
      ? orderDocuments(page.documents.map(toProductDocument))
      : [];
    lines.push(...renderSpecRows(specs, link.productName));
    lines.push(...renderPartList(page.partList));
    lines.push(...renderDocuments(documents, documentsQueried));

    return {
      text: lines.join('\n'),
      products: [],
      matched: false,
      linkResolved: true,
      linkProductName: link.productName,
      linkSnapshot: {
        url: link.url,
        productName: link.productName,
        sku: link.sku,
        title: page.title,
        specRows: specs,
        partList: page.partList,
        documents: page.documents.map(toProductDocument),
      },
    };
  }

  private async resolveProducts(
    question: string,
    link: ProductLinkInfo | null,
  ): Promise<SkuProduct[]> {
    try {
      if (link) {
        if (link.sku) {
          const bySku: SkuProduct | null = await this.skuService.findBySku(
            link.sku,
          );
          if (bySku) return [bySku];
        }
        if (link.productName) {
          const byName: SkuProduct | null =
            await this.skuService.findProductByName(link.productName);
          if (byName) return [byName];
        }
        return [];
      }

      const bySku: SkuProduct[] = await this.skuService.resolveProducts(question);
      if (bySku.length > 0) return bySku;
      return await this.skuService.resolveByModelName(question);
    } catch (error) {
      this.logger.warn(
        `sku resolve failed: reason=${error instanceof Error ? error.message : String(error)}`,
      );
      return [];
    }
  }

  private async safeLink(question: string): Promise<ProductLinkInfo | null> {
    try {
      return await this.productLinkService.resolve(question);
    } catch (error) {
      this.logger.warn(
        `product link resolve failed: reason=${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return null;
    }
  }

  private async safePage(pageUrl: string): Promise<PageSnapshot> {
    try {
      return await this.productSpecService.loadPage(pageUrl);
    } catch (error) {
      this.logger.warn(
        `product page load failed: url=${pageUrl} reason=${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return {
        fetched: false,
        url: pageUrl,
        title: null,
        productName: null,
        sku: null,
        tables: [],
        partList: [],
        documents: [],
        price: null,
        fetchedAt: null,
        failureReason: error instanceof Error ? error.message : String(error),
      };
    }
  }

  private async safeFlashes(sku: string): Promise<ProductFlashInfo[]> {
    try {
      return await this.skuService.findFlashes(sku);
    } catch (error) {
      this.logger.warn(
        `sku flash load failed: sku=${sku} reason=${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return [];
    }
  }

  private async safeDocuments(
    product: SkuProduct,
  ): Promise<{ documents: ProductDocument[]; wikiUrl: string | null }> {
    try {
      const row = await this.skuService.findRowBySku(product.sku);
      if (!row) return { documents: [], wikiUrl: product.wikiUrl };
      const result = await this.productDocService.loadFor(row);
      return {
        documents: result.documents,
        wikiUrl: result.wikiUrl ?? product.wikiUrl,
      };
    } catch (error) {
      this.logger.warn(
        `product documents load failed: sku=${product.sku} reason=${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return { documents: [], wikiUrl: product.wikiUrl };
    }
  }
}
