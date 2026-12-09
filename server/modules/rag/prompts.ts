import {
  PRODUCT_CATEGORY_LABELS,
  type ProductCategory,
  type ProductFlashInfo,
  type SourceConflict,
} from '@shared/api.interface';
import {
  pickModelLinks,
  type ModelDocInput,
  type ModelLinkSelection,
} from '@server/modules/sku/model-links';

export interface RetrievalContext {
  systemPrompt: string;
  userContent: string;
}

export interface PromptChunk {
  materialTitle: string;
  sectionTitle: string | null;
  pageNumber: number | null;
  content: string;
  /** 内容超出单条预算，只提供了命中位置附近的节选 */
  truncated?: boolean;
  /** 原始型号标识：本资料是型号继承回退召回的 */
  inheritedFrom?: string | null;
}

export interface PromptWebPage {
  url: string;
  title: string;
  text: string;
}

export interface PromptSearchResult {
  title: string;
  url: string;
  snippet: string;
}

export interface PromptProduct {
  sku: string;
  productName: string;
  productUrl: string | null;
  wikiUrl: string | null;
  documents: { title: string; url: string; kind: string }[];
  flashes?: ProductFlashInfo[];
  productCategory: ProductCategory;
}

const BASE_SYSTEM_PROMPT = `你是售前/销售技术支持助手，只能基于「参考资料」回答用户问题。参考资料按提示中实际给出的类别为准：
- 网页资料：用户消息中链接的实时抓取内容（正文与规格表），编号为 [网页N]，优先级最高。
- 知识库资料：材料库中检索到的分块，编号为 [资料N]。

规则：
1. 参数、规格、接口、出厂配置、无线/网络能力等问题，必须优先引用网页资料中的原文数值与型号，不得改写或推断。检索到的知识库分块中若已包含该型号的规格原文（接口、槽位、供电、网络、DI/DO 等），必须逐条列出具体数值并标注 [资料N]；只有确实找不到时才可说「资料中未提及」。问题指定了具体型号（如 J3010、J4011B、A205E）时，只能使用明确标注该型号的规格：不同型号、同系列不同载板（如 J3010 与 J4012、J401-Mini 载板与 J301 载板）的接口与参数不得互相套用；资料里只出现别的型号时，必须说明「该型号的资料中未提及」，不得把相邻型号或载板的规格当成它的规格。问某型号整机的接口时，以「主要接口」「规格参数」等整机规格为准；载板（Carrier Board）章节只描述载板本体，未明确标注属于该型号时不得用来回答整机接口。
2. 参考资料中没有提到的内容，明确说「资料中未提及」，不得使用自身知识补充，不得编造。
3. 知识库资料只能作为补充，与网页资料冲突时以网页资料为准并说明冲突。
4. 回答中必须用 [网页1]、[资料1] 的形式标注依据来源。
5. 若提示中说明某些链接无法读取，回答开头必须明确告知「无法读取该链接」，禁止猜测链接内容。
6. 价格、合同、交付等商务信息只引用原文，不做解读或承诺。
7. 使用简体中文，结构清晰；涉及规格时优先用列表或表格呈现，可直接用于对客户沟通。
8. 涉及具体硬件组合的适配、兼容、实测结论（例如某型号相机是否适配某载板、能否直接替换）时，只能引用网页资料或知识库中的明确事实，禁止用通用资料或自身知识做推断；资料不足时必须直接说明「需实测验证或咨询厂商」，不得给出推测性结论。
9. 回答必须按顺序输出三段，每段以单独一行的小标题开头（不要用 # 号、不要加粗）：结论、依据与证据、置信度。「参考链接」段由系统统一追加，你不要自己罗列链接清单。
10. 「结论」段先给可执行结论；每条关键结论后面必须紧跟「（来源：<文档名> / <章节标题>）」形式的标注，文档名与章节标题按参考资料中给出的来源与章节写，不要写行号（行号由系统统一补全），不得只写「根据资料」。
11. 「依据与证据」段逐条列出支撑上述结论的原文依据与来源编号；没有原文支撑的推断一律不写。
12. 「置信度」段只写一行「总体：高 / 中 / 低」，不要写判定规则说明、不要自评「无已验证数据」（判定规则与置信度由系统统一规范）；没有证据的结论不得给出，改为在结论里说明需实测或需向厂商确认。`;

const PRODUCT_RULES = `

SKU 产品上下文规则（本次问题中的 SKU 已匹配到具体产品，强制执行）：
- 产品名称、商详页、Wiki 与文档链接只能引用用户消息「产品信息」段给出的内容，不得改写产品名、不得编造链接。
- 回答中首次提到该产品时必须写成「产品名（SKU 编码）」，例如「reComputer J4012（SKU 100088050）」。
- 客户询问数据手册、说明书、文档等文件时：先在「产品信息 / 已找到的文档」中列出对应链接；没有对应文件时明确说明「未在该产品商详页 / Wiki 找到该文档」，并给出商详页或 Wiki 链接供客户确认。
- 文档列表为空只代表本次未抓取到，不得断言该产品没有文档。
- 客户询问 3D / STEP / 三维模型文件时：「产品信息」里列出「3D / STEP 模型直链」的直接给出该链接并附上商详页链接；标注「同系列共用模型」的要明确说明该模型为同系列共用、以商详页 Documents 为准；只有「位于商详页 Documents 区」说明的（压缩包），只给商详页链接并说明客户可到 Documents 区自行下载。禁止编造模型链接。
- 客户问出厂预装系统 / 固件版本 / 出厂镜像 / 刷机包时，只能按「出厂烧录配置」逐字给出镜像包名、JetPack 版本、烧录脚本与 PCBA 品号；配置为「未收录」时必须明确说明「未收录该 SKU 的出厂烧录配置」，不得用其他 SKU 或通用 JetPack 版本代替。
- 「出厂烧录配置」中标注按 PCBA 品号 / 载板展开的条目，回答时需提醒「该配置按品号 / 载板对应，具体以实物标签为准」。
- 产品类别为「配件 / 原厂套件」时不涉及 Seeed 出厂整机镜像：客户问出厂版本 / 固件时，说明「该 SKU 为配件 / 原厂套件，无 Seeed 出厂整机镜像」，不得套用同系列整机的镜像；产品类别为「载板」时按载板 PCBA 固件口径说明。`;

const SEARCH_RULES = `

补充参考资料类别与规则（本次提供了搜索资料）：
- 搜索资料：知识库不足时联网检索到的公开资料，编号为 [搜索N]。
13. 搜索资料只能用于规格、参数、算力、显存、带宽、功耗、性能对比等可由技术参数推导的理论分析，引用时必须标注 [搜索N]，置信度按规则 12 判定且最高为「中」。
14. 涉及适配/兼容/实测结论时，不得引用搜索资料做推断，仍按规则 8 处理。
15. 「参考链接」段由系统追加，不要自行编写 URL 清单。`;

const VERBATIM_RULES = `

逐字摘录规则（本次为规格/参数/表格类问题，强制执行）：
- 数值、单位、列名、接口数量必须逐字摘录参考资料原文，禁止改写、换算、四舍五入、合并列值，禁止用同义说法替换原文用词。
- 型号、接口名称、供电规格、尺寸重量等字段保留原文写法与大小写；原文是表格列名的，按列名逐列对应输出。
- 原文没有给出的数值直接说明「资料中未提及」，不得补算或推测。`;

const CONFLICT_RULES = `

来源冲突规则（本次参考资料存在互相矛盾的字段，强制执行）：
- 「依据与证据」段必须分别列出每个来源对冲突字段给出的值，并说明差异所在，禁止只给一个值，也禁止把不同来源的值合并成一个。
- 「置信度」段必须明确写「存在来源冲突，置信度：低」。
- 禁止静默选取其中一个来源的数值作为结论；如需给出结论，必须先说明冲突存在。`;

export interface PromptSelectionGuide {
  url: string;
  title: string;
  snippet: string;
}

export function buildAnswerPrompt(params: {
  question: string;
  chunks: PromptChunk[];
  webPages: PromptWebPage[];
  selectionGuides?: PromptSelectionGuide[];
  unreadableUrls: string[];
  searchResults?: PromptSearchResult[];
  /** 多来源互相矛盾的字段，给出时要求模型逐条列出差异 */
  conflicts?: SourceConflict[];
  /** 规格/参数类问题：要求逐字摘录原文 */
  verbatim?: boolean;
  /** 问题里出现的具体型号，用于约束不得跨型号套用规格 */
  modelTokens?: string[];
  /** 问题中的 SKU 已匹配到的产品（用于产品名 + SKU 的表述与文档链接） */
  product?: PromptProduct | null;
}): RetrievalContext {
  const parts: string[] = [];
  const searchResults = params.searchResults ?? [];
  const conflicts: SourceConflict[] = params.conflicts ?? [];
  const verbatim = params.verbatim === true;
  const modelTokens = params.modelTokens ?? [];
  const asksCarrierBoard = /载板|carrier\s*board/i.test(params.question);

  if (params.unreadableUrls.length > 0) {
    parts.push(
      `注意：以下链接无法读取：${params.unreadableUrls.join('、')}。回答开头必须先明确说明无法读取该链接，只能基于知识库资料回答，禁止猜测链接内容。`,
    );
  }

  if (params.product) {
    const product: PromptProduct = params.product;
    const lines: string[] = [
      `产品名称：${product.productName}`,
      `SKU：${product.sku}`,
      `产品类别：${PRODUCT_CATEGORY_LABELS[product.productCategory]}`,
    ];
    if (product.productUrl) lines.push(`商详页：${product.productUrl}`);
    if (product.wikiUrl) lines.push(`Wiki：${product.wikiUrl}`);
    const allDocuments: PromptProduct['documents'] = product.documents ?? [];
    const documents: PromptProduct['documents'] = allDocuments.filter(
      (doc: PromptProduct['documents'][number]) => doc.kind !== 'model',
    );
    if (documents.length > 0) {
      const docLines: string[] = documents.map(
        (doc: PromptProduct['documents'][number], index: number) =>
          `  - [文档${index + 1}]（类型：${doc.kind}）${doc.title} - ${doc.url}`,
      );
      lines.push(`已找到的文档：\n${docLines.join('\n')}`);
    } else if (allDocuments.length === 0) {
      lines.push('已找到的文档：无（未从商详页 / Wiki 抓取到文档链接）');
    }
    const modelSelection: ModelLinkSelection = pickModelLinks(
      product.productName,
      allDocuments,
    );
    if (modelSelection.exact.length > 0) {
      const modelLines: string[] = modelSelection.exact.map(
        (doc: ModelDocInput) => `  - ${doc.title} - ${doc.url}`,
      );
      if (product.productUrl) {
        modelLines.push(`  - 模型所在商详页 - ${product.productUrl}`);
      }
      lines.push(
        `3D / STEP 模型直链（本型号可用，可直接给客户下载）：\n${modelLines.join('\n')}`,
      );
    }
    if (modelSelection.family.length > 0) {
      const familyLines: string[] = modelSelection.family.map(
        (doc: ModelDocInput) => `  - ${doc.title} - ${doc.url}`,
      );
      if (product.productUrl) {
        familyLines.push(`  - 模型所在商详页 - ${product.productUrl}`);
      }
      lines.push(
        `3D / STEP 模型直链（同系列共用模型，需告知客户以商详页 Documents 为准）：\n${familyLines.join('\n')}`,
      );
    }
    if (modelSelection.browse.length > 0) {
      lines.push(
        `3D / STEP 模型：另有 ${modelSelection.browse.length} 个为压缩包，位于该产品商详页 Documents 区${
          product.productUrl ? `（${product.productUrl}）` : ''
        }`,
      );
    }
    const flashes: ProductFlashInfo[] = product.flashes ?? [];
    if (flashes.length > 0) {
      const flashLines: string[] = flashes.slice(0, 5).map(
        (flash: ProductFlashInfo, index: number) => {
          const parts: string[] = [
            `镜像：${flash.flashImage ?? '未记录'}`,
            `JetPack：${flash.jetpackVersion ?? '未记录'}`,
          ];
          if (flash.imageDate) parts.push(`镜像日期：${flash.imageDate}`);
          if (flash.flashScript) parts.push(`烧录脚本：${flash.flashScript}`);
          if (flash.pcbaCode) {
            parts.push(
              `PCBA 品号：${flash.pcbaCode}${flash.pcbaBoard ? `（${flash.pcbaBoard}）` : ''}`,
            );
          }
          const caveat: string =
            flash.matchConfidence === 'high'
              ? ''
              : '（按 PCBA 品号 / 载板展开，以实物为准）';
          return `  - [烧录${index + 1}] ${parts.join('；')}${caveat}`;
        },
      );
      lines.push(`出厂烧录配置：\n${flashLines.join('\n')}`);
    } else if (product.productCategory === 'accessory') {
      lines.push('出厂烧录配置：该 SKU 为配件 / 原厂套件，无 Seeed 出厂整机镜像');
    } else {
      lines.push('出厂烧录配置：未收录');
    }
    parts.push(`产品信息（问题中的 SKU 已匹配到该产品）：\n${lines.join('\n')}`);
  }

  if (params.webPages.length > 0) {
    const webBlocks = params.webPages.map(
      (page: PromptWebPage, index: number) =>
        `[网页${index + 1}]（标题：${page.title}，链接：${page.url}）\n${page.text}`,
    );
    parts.push(`网页资料：\n\n${webBlocks.join('\n\n')}`);
  }

  const selectionGuides: PromptSelectionGuide[] = params.selectionGuides ?? [];
  if (selectionGuides.length > 0) {
    const guideBlocks = selectionGuides.map(
      (guide: PromptSelectionGuide, index: number) =>
        `[选型${index + 1}]（标题：${guide.title}，链接：${guide.url}）\n${guide.snippet}`,
    );
    parts.push(
      `选型指南资料（Seeed 官方产品 / 相机 / 配件选型指南页的命中片段）：\n\n${guideBlocks.join(
        '\n\n',
      )}`,
    );
  }

  if (params.chunks.length > 0) {
    const chunkBlocks = params.chunks.map((chunk: PromptChunk, index: number) => {
      const meta: string[] = [];
      if (chunk.materialTitle) meta.push(`来源: ${chunk.materialTitle}`);
      if (chunk.sectionTitle) meta.push(`章节: ${chunk.sectionTitle}`);
      if (chunk.pageNumber != null) meta.push(`页码: ${chunk.pageNumber}`);
      const metaText = meta.length > 0 ? `（${meta.join('，')}）` : '';
      const notice = chunk.truncated
        ? '（该资料为章节节选，仅包含命中位置附近的内容）'
        : '';
      const inheritNotice = chunk.inheritedFrom
        ? `（型号继承：本资料为 ${chunk.inheritedFrom} 同系列同载板型号的硬件规格，引用时必须注明「来源：${chunk.inheritedFrom} 同系列载板通用」）`
        : '';
      const carrierNotice =
        !asksCarrierBoard &&
        /载板|carrier\s*board/i.test(
          `${chunk.materialTitle ?? ''} ${chunk.sectionTitle ?? ''}`,
        )
          ? '（本资料描述载板本体，不是整机规格，不能用来回答整机接口）'
          : '';
      return `[资料${index + 1}]${metaText}${notice}${inheritNotice}${carrierNotice}\n${chunk.content}`;
    });
    parts.push(`知识库资料：\n\n${chunkBlocks.join('\n\n')}`);
  }

  if (searchResults.length > 0) {
    const searchBlocks = searchResults.map(
      (item: PromptSearchResult, index: number) =>
        `[搜索${index + 1}]（标题：${item.title}，链接：${item.url}）\n${item.snippet}`,
    );
    parts.push(
      `搜索资料（联网检索，仅可用于规格与性能的理论分析，禁止用于适配/兼容/实测结论推断）：\n\n${searchBlocks.join('\n\n')}`,
    );
  }

  const citationHints = ['[网页N]', '[资料N]'];
  if (searchResults.length > 0) citationHints.push('[搜索N]');

  if (conflicts.length > 0) {
    const conflictLines = conflicts.map((conflict: SourceConflict) => {
      const values = conflict.values
        .map((item: { label: string; value: string }) => `${item.label} 值${item.value}`)
        .join(' ；');
      return `- ${conflict.field}：${values}`;
    });
    parts.push(`来源冲突（必须分别列出，不得合并）：\n${conflictLines.join('\n')}`);
  }

  parts.push(`问题：${params.question}`);

  const modelTokensText = modelTokens;
  if (modelTokensText.length > 0) {
    parts.push(
      `本次问题指定的型号：${modelTokensText.join('、')}。只有正文中明确出现这些型号的资料，才能作为该型号规格的依据；只提到其他型号（同系列其它型号、不同载板等）的资料不得用来回答该型号的接口与参数，遇到这种情况必须说明「该型号的资料中未提及」。`,
    );
  }
  parts.push(`请仅基于上述参考资料回答，并用 ${citationHints.join(' / ')} 标注来源编号。`);

  if (verbatim) {
    parts.push(
      '本次为规格/参数类问题：回答中的数值、单位、列名与接口数量必须逐字摘录原文，禁止改写、换算、四舍五入或合并列值。',
    );
  }

  const inheritedChunks = params.chunks.filter(
    (chunk: PromptChunk) => Boolean(chunk.inheritedFrom),
  );
  if (inheritedChunks.length > 0) {
    parts.push(
      '本次有资料来自型号继承（同系列同载板型号的规格）：结论中引用这些资料时必须写明「来源：<提供规格的型号> 规格（<原始型号> 同系列载板通用）」，不得声称原始型号有单独的实测数据。',
    );
  }

  const systemPrompt = `${BASE_SYSTEM_PROMPT}${searchResults.length > 0 ? SEARCH_RULES : ''}${verbatim ? VERBATIM_RULES : ''}${conflicts.length > 0 ? CONFLICT_RULES : ''}${params.product ? PRODUCT_RULES : ''}`;

  return {
    systemPrompt,
    userContent: parts.join('\n\n'),
  };
}
