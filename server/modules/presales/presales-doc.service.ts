import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  and,
  count,
  desc,
  eq,
  ilike,
  inArray,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import {
  DRIZZLE_DATABASE,
  type PostgresJsDatabase,
} from '@lark-apaas/fullstack-nestjs-core';

import {
  accessorySubstitute,
  jetpackUbuntuMap,
  presalesDoc,
  skuProducts,
} from '@server/database/schema';
import {
  DOC_CATEGORY_LABELS,
  isDocCategory,
  isDocStatus,
} from '@shared/api.interface';
import type {
  AiContextProduct,
  AiContextResponse,
  CreateDocRequest,
  DocListQuery,
  DocListResponse,
  PresalesDoc,
  UpdateDocRequest,
} from '@shared/api.interface';

import {
  detectAccessoryCompatibility,
  renderAccessoryContext,
  type AccessoryDetection,
  type AccessorySubstitute,
} from './accessory-compat';
import { rankDocsByQuestion } from './doc-rank';
import { pickPrimarySku, type SkuCatalogRow } from './doc-sku';
import { KnowledgeCardService } from './knowledge-card.service';
import { LinkCandidateService } from './link-candidate.service';
import { ParamMatrixService } from './param-matrix.service';
import { BoardLibraryService } from './board-library.service';
import { DocFinderService, type DocFinderResult } from './doc-finder.service';
import {
  detectBoardFileIntent,
  renderBoardLibraryContext,
  type BoardLibrarySection,
} from './board-library';
import { ProductContextService } from './product-context.service';
import type { LinkPageSnapshot } from './product-context.service';
import {
  detectSystemVersionQuestion,
  renderSystemVersionContext,
  type JetpackUbuntuRow,
} from './system-version';

const docColumns = {
  id: presalesDoc.id,
  name: presalesDoc.name,
  model: presalesDoc.model,
  category: presalesDoc.category,
  summary: presalesDoc.summary,
  highlights: presalesDoc.highlights,
  specs: presalesDoc.specs,
  scenarios: presalesDoc.scenarios,
  faq: presalesDoc.faq,
  tags: presalesDoc.tags,
  status: presalesDoc.status,
  inProductLine: presalesDoc.inProductLine,
  productUrl: presalesDoc.productUrl,
  createdAt: presalesDoc.createdAt,
  updatedAt: presalesDoc.updatedAt,
  createdBy: sql<string | null>`(${presalesDoc.createdBy}).user_id`,
};

const RECOMMEND_INTENT_PATTERN =
  /推荐|选型|哪款|哪一款|哪种|合适|适合|替代|替换|对标|对比|方案|有没有.{0,8}(型号|设备|产品)/;

const DEFAULT_DOC_LIMIT = 5;
const RECOMMEND_DOC_LIMIT = 8;
const IN_LINE_DOC_LIMIT = 3;
const SKU_MAX_CATALOG_ROWS = 500;

const SKU_USAGE_RULE =
  '【SKU 使用规则】推荐具体产品时，资料标注了【SKU】的写成「产品名称（SKU 编号）」；资料没有标注 SKU 的产品不要编造编号，只写产品名称。';

/** 链接产品尚未入库时的作答口径 */
const LINK_CANDIDATE_RULE = [
  '【未收录产品作答规则】该产品资料库尚未收录，但链接商详页可以正常读取，请按以下规则作答：',
  '- 直接依据上文【商详页规格】【出货清单】【可用文档】的原文回答客户问题，不要因为资料库未收录而拒答',
  '- 不得用同系列其它型号的参数替代',
  '- 页面没有的信息（出厂固件 / 价格 / 交期等）写「需向产品同事确认」',
  '- 回答末尾补一句：该型号资料尚未入库，已提交资料审核，后续可直接询问',
].join('\n');

/** 所有回答的输出结构：先给结论，再展开依据 */
const ANSWER_STRUCTURE_RULE = [
  '【回答结构：先结论，后分析】（任何模式、任何问题都遵守）',
  '- 第一段必须是结论：直接给出客户问的那个答案——具体数值、能或不能、是哪个型号、该怎么做；一句话能答完就用一句话',
  '- 结论之后才展开依据与分析：支撑数据、适用条件、例外与限制、需确认事项',
  '- 禁止在结论前铺垫：不要用「我们先分析一下」「根据资料显示，让我们看看」这类开场，不要复述客户问题，不要先罗列推导过程',
  '- 用小标题时第一个小标题固定为「结论」，结论段不超过 3 句',
  '- 推荐 / 选型类问题：结论段先给「首选型号 + 一句话原因」，再展开候选对比',
].join('\n');

/** 作答推理规则：资料未列出不等于不支持、区分适配器额定与板子上限、缺型号先澄清等 */
const REASONING_RULES = [
  '【作答推理规则】（与其它上下文冲突时，以本规则为准）',
  '1. 判断「不具备」要看证据类型：商详页 Specification、出货清单、参数对比表属于穷举型清单，问到的接口 / 功能在清单里没有、或已标明用途受限（如 Type-C 标为 Device Mode/Debug），就视为不具备，直接给否定结论（写「该机型没有…」「该口仅用于…，不能对外供电」），不要写「资料未提及」；教程、Wiki、FAQ、群聊这类非穷举资料没写到某功能时，才写「现有资料未明确说明，需向技术支持确认」。清单里已列出的接口不得说成未提及。',
  '2. 区分「适配器额定参数」与「板子最大限制」：19V/4.74A 这类数字是配套电源适配器的输出能力，不是载板输入上限，不要把适配器铭牌值当成板子最大电流。',
  '3. Super 与非 Super 是不同产品：Super / Mini 机型需 19V 供电才能开启 MAXN（Super）模式，Classic / Industrial / Robotics 不支持该模式；引用 Wiki、JetPack 与固件时必须对应该 SKU 自己的系列，不得用 Super 页面回答非 Super 机型，反之亦然。',
  '4. 同载板参数可共享：同一载板（J301 / J401 / J4012 / J5012 / J601 / A205 / A206 / A603）的不同整机，DC 接口、USB 口数量、M.2 / Mini-PCIe / 40-pin 等载板级接口一致；某整机页面未列出时，可用【售前知识卡片】里同载板的信息补充，并说明依据来自同载板。',
  '5. 客户写的是简写或错字时先归一化：X30 = XT30，DC5525 = 5.5×2.5mm 圆孔；仍无法对应时向客户确认型号，不要当作不支持。',
  '6. 问题没有指明型号 / SKU 时：先一句话说明结论适用于哪个系列，再列出 2-3 个同系列具体型号请客户确认；不要基于猜测的型号给出具体数值。',
  '7. 资料里确实没有答案时给替代路径：给出可查的官方链接（商详页 / Wiki / 数据表）、同系列最接近型号，或建议联系技术支持，不要只回复「没有资料」。',
  '8. 客户发来图片时：若上下文里有【客户提供图片的识别结果】，据其识别型号与可见部件作答，并在答案里说明「按图片识别结果」；识别结果写看不清的部分不得编造，请客户补充型号或清晰照片，必要时建议转人工。',
  '9. 【售前知识卡片】与【商详页规格】同属已验证依据：卡片里的数值、映射与接口能力可直接引用，并在依据里注明「来源：售前知识卡片 / 卡片名」；不要因为资料库正文没写就回答「无已验证数据」或把已列出的参数当作未提及。',
  '10. 客户按参数选型（算力 TOPS、CPU / GPU 核心数、内存、是否带外壳整机）时：先用【售前知识卡片 / Jetson SoC 接口能力】把参数对应到模组型号，再用【可选产品目录（参数对比表）】里对应整机「搭配模组」映射到整机候选，功能与接口按目录逐项核对；客户参数无完全对应时，必须给 2-4 个最接近候选，逐条标满足 / 超标 / 不满足 + 差距，不得只回「未找到，需向技术支持确认」。',
  '11. 客户问「能不能实现 N 路 XX 控制 / 能不能接 N 个 XX」这类数量型能力时：直接数【参数对比表】与【商详页规格】里该接口的实际通道数，少于客户要求就写「不具备 / 需要扩展板或外置模块」并给出实际路数；表中该接口整组未标注写成「不具备该接口」（视为无此功能），不要写「资料未提及」。',
  '12. SKU 与型号必须逐字照抄上下文原文（如 114110314、114993551），不得增删或改写任何字符；上下文没给出的 SKU 不要自己拼，直接写型号名。',
  '13. 问题同时提到两个或更多型号（如「Mini J3011 和 Super J3011」「206001695 和 206001695-2」）时，每个型号都要单独取资料并逐项对比（算力、接口、供电、软件），不得用其中一个的资料代替另一个，也不得对其中一个写「资料未提及」而罔顾已给的同系列卡片。',
  '14. 非本团队产品线的产品（ODYSSEY、Grove Vision、reSpeaker、reBot 等）不得作为推荐、方案候选或「可以外接」的例证；客户问本团队产品能不能做到时，只能基于本团队产品线回答，必要时一句话说明该类需求不属于本团队产品线。',
  '15. 客户说「官方套件 / Dev Kit / 官方 Orin Nano Super 套件」时指 NVIDIA 官方开发者套件，不要直接替换成自家某型号；需要举证时先给官方套件的规格，再另段说明自家替代型号（如 Classic J5012 替代 AGX Orin 64GB Dev Kit）的差异。',
].join('\n');

const docMatchesProduct = (
  doc: PresalesDoc,
  productNames: string[],
): boolean => {
  const model: string = doc.model?.toLowerCase() ?? '';
  if (model.length >= 4) {
    return productNames.some((name: string) => name.includes(model));
  }
  const words: string[] = doc.name.toLowerCase().match(/[a-z]{4,}/g) ?? [];
  return words.some((word: string) =>
    productNames.some((name: string) => name.includes(word)),
  );
};

/**
 * SKU / 型号已精确命中且不是选型类问题时，资料收敛到该产品的条目，
 * 避免其它型号与非本产品线资料把上下文撞满、拖慢生成并带偏结论。
 */
const narrowDocsByProducts = (
  docs: PresalesDoc[],
  products: AiContextProduct[],
  question: string,
): PresalesDoc[] => {
  if (products.length === 0) return docs;
  if (RECOMMEND_INTENT_PATTERN.test(question)) return docs;
  const productNames: string[] = products.map((product: AiContextProduct) =>
    product.productName.toLowerCase(),
  );
  const matched: PresalesDoc[] = docs.filter((doc: PresalesDoc) =>
    docMatchesProduct(doc, productNames),
  );
  // 产品已明确时只信该产品自己的资料；无资料的靠商详页规格与参数矩阵回答，
  // 不能回落成“全部检索结果”，否则会把其它型号的参数当成本产品参数
  return matched;
};

/** 链接指向的产品未收录进目录时，资料只保留与该产品名相关的条目（通常为空） */
const narrowDocsByName = (
  docs: PresalesDoc[],
  names: (string | null)[],
): PresalesDoc[] => {
  const productNames: string[] = names
    .filter((name): name is string => typeof name === 'string' && name.trim().length >= 4)
    .map((name: string) => name.toLowerCase());
  if (productNames.length === 0) return [];
  return docs.filter((doc: PresalesDoc) =>
    docMatchesProduct(doc, productNames),
  );
};

interface DocRow {
  id: string;
  name: string;
  model: string | null;
  category: string;
  summary: string | null;
  highlights: string[] | null;
  specs: string | null;
  scenarios: string | null;
  faq: string | null;
  tags: string[] | null;
  status: string;
  inProductLine: boolean;
  productUrl: string | null;
  createdAt: Date;
  updatedAt: Date;
  createdBy: string | null;
}

const toDoc = (row: DocRow, sku: string | null): PresalesDoc => ({
  id: row.id,
  name: row.name,
  model: row.model,
  sku,
  category: isDocCategory(row.category) ? row.category : 'other',
  summary: row.summary,
  highlights: row.highlights ?? [],
  specs: row.specs,
  scenarios: row.scenarios,
  faq: row.faq,
  tags: row.tags ?? [],
  status: isDocStatus(row.status) ? row.status : 'draft',
  inProductLine: row.inProductLine,
  productUrl: row.productUrl,
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
  createdBy: row.createdBy,
});

const renderDocForAi = (doc: PresalesDoc): string =>
  doc.inProductLine
    ? [
        `【资料名称】${doc.name}`,
        doc.model ? `【型号】${doc.model}` : '',
        doc.sku
          ? `【SKU】${doc.sku}（推荐该产品时必须标注此 SKU，不得替换为其它编号）`
          : '',
        `【分类】${DOC_CATEGORY_LABELS[doc.category]}`,
        '【产品线归属】本团队产品线，可直接对外推荐',
        doc.productUrl ? `【商品详情页】${doc.productUrl}` : '',
        doc.summary ? `【简介】${doc.summary}` : '',
        doc.highlights.length > 0
          ? `【核心能力】${doc.highlights.join('；')}`
          : '',
        doc.specs ? `【技术参数】\n${doc.specs}` : '',
        doc.scenarios ? `【应用场景】${doc.scenarios}` : '',
        doc.faq ? `【常见问题】\n${doc.faq}` : '',
      ]
        .filter((line) => line.length > 0)
        .join('\n')
        .slice(0, 2600)
    : [
        `【资料名称】${doc.name}`,
        doc.model ? `【型号】${doc.model}` : '',
        `【分类】${DOC_CATEGORY_LABELS[doc.category]}`,
        '【产品线归属】不属于本团队产品线：需直接告知客户该产品不在我们的产品线内，不得作为推荐产品、不得给出报价、不展开技术参数',
        doc.productUrl ? `【商品详情页】${doc.productUrl}` : '',
      ]
        .filter((line) => line.length > 0)
        .join('\n')
        .slice(0, 600);

@Injectable()
export class PresalesDocService {
  private readonly logger = new Logger(PresalesDocService.name);
  constructor(
    @Inject(DRIZZLE_DATABASE)
    private readonly db: PostgresJsDatabase,
    private readonly productContext: ProductContextService,
    private readonly paramMatrix: ParamMatrixService,
    private readonly boardLibrary: BoardLibraryService,
    private readonly linkCandidate: LinkCandidateService,
    private readonly docFinder: DocFinderService,
    private readonly knowledgeCard: KnowledgeCardService,
  ) {}

  async list(query: DocListQuery): Promise<DocListResponse> {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 12;
    const conditions: SQL[] = [];

    if (query.keyword?.trim()) {
      const pattern = `%${query.keyword.trim()}%`;
      const keywordCondition = or(
        ilike(presalesDoc.name, pattern),
        ilike(presalesDoc.model, pattern),
        ilike(presalesDoc.summary, pattern),
        ilike(presalesDoc.specs, pattern),
      );
      if (keywordCondition) conditions.push(keywordCondition);
    }
    if (query.category) {
      conditions.push(eq(presalesDoc.category, query.category));
    }
    if (query.status) {
      conditions.push(eq(presalesDoc.status, query.status));
    }
    if (query.inProductLine !== undefined) {
      conditions.push(
        eq(presalesDoc.inProductLine, query.inProductLine),
      );
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    const rows: DocRow[] = await this.db
      .select(docColumns)
      .from(presalesDoc)
      .where(whereClause)
      .orderBy(desc(presalesDoc.updatedAt))
      .limit(pageSize)
      .offset((page - 1) * pageSize);

    const [totalRow] = await this.db
      .select({ value: count() })
      .from(presalesDoc)
      .where(whereClause);

    return {
      items: await this.attachSkus(rows),
      total: totalRow?.value ?? 0,
      page,
      pageSize,
    };
  }

  async getById(id: string): Promise<PresalesDoc> {
    const rows: DocRow[] = await this.db
      .select(docColumns)
      .from(presalesDoc)
      .where(eq(presalesDoc.id, id))
      .limit(1);
    const row = rows[0];
    if (!row) throw new NotFoundException('资料不存在或已被删除');
    const [doc] = await this.attachSkus([row]);
    return doc;
  }

  private async attachSkus(rows: DocRow[]): Promise<PresalesDoc[]> {
    if (rows.length === 0) return [];
    const models: string[] = Array.from(
      new Set(
        rows
          .map((row: DocRow) => row.model?.trim() ?? '')
          .filter((model: string) => model.length >= 3),
      ),
    );
    if (models.length === 0) {
      return rows.map((row: DocRow) => toDoc(row, null));
    }

    const patterns: SQL[] = models.map((model: string) =>
      ilike(
        skuProducts.productName,
        `${model.replace(/[%_\\]/g, (char: string) => `\\${char}`)}%`,
      ),
    );
    const catalog: SkuCatalogRow[] = await this.db
      .select({
        sku: skuProducts.sku,
        productName: skuProducts.productName,
        productStage: skuProducts.productStage,
      })
      .from(skuProducts)
      .where(or(...patterns))
      .limit(SKU_MAX_CATALOG_ROWS);

    return rows.map((row: DocRow) =>
      toDoc(row, pickPrimarySku(row.model, catalog)),
    );
  }

  async create(dto: CreateDocRequest, userId: string): Promise<PresalesDoc> {
    const name = dto.name.trim();
    if (!name) throw new BadRequestException('产品名称不能为空');

    const [created] = await this.db
      .insert(presalesDoc)
      .values({
        name,
        model: dto.model?.trim() || null,
        category: dto.category,
        summary: dto.summary?.trim() || null,
        highlights: dto.highlights ?? [],
        specs: dto.specs?.trim() || null,
        scenarios: dto.scenarios?.trim() || null,
        faq: dto.faq?.trim() || null,
        tags: dto.tags ?? [],
        status: dto.status ?? 'published',
        inProductLine: dto.inProductLine ?? true,
        productUrl: dto.productUrl?.trim() || null,
        createdBy: userId,
        updatedBy: userId,
      })
      .returning({ id: presalesDoc.id });

    return this.getById(created.id);
  }

  async update(
    id: string,
    dto: UpdateDocRequest,
    userId: string,
  ): Promise<PresalesDoc> {
    const patch: Partial<typeof presalesDoc.$inferInsert> = {};

    if (dto.name !== undefined) {
      const name = dto.name.trim();
      if (!name) throw new BadRequestException('产品名称不能为空');
      patch.name = name;
    }
    if (dto.model !== undefined) patch.model = dto.model.trim() || null;
    if (dto.category !== undefined) patch.category = dto.category;
    if (dto.summary !== undefined) patch.summary = dto.summary.trim() || null;
    if (dto.highlights !== undefined) patch.highlights = dto.highlights;
    if (dto.specs !== undefined) patch.specs = dto.specs.trim() || null;
    if (dto.scenarios !== undefined) patch.scenarios = dto.scenarios.trim() || null;
    if (dto.faq !== undefined) patch.faq = dto.faq.trim() || null;
    if (dto.tags !== undefined) patch.tags = dto.tags;
    if (dto.status !== undefined) patch.status = dto.status;
    if (dto.inProductLine !== undefined) patch.inProductLine = dto.inProductLine;
    if (dto.productUrl !== undefined) {
      patch.productUrl = dto.productUrl.trim() || null;
    }

    if (Object.keys(patch).length === 0) {
      throw new BadRequestException('未提供可更新字段');
    }

    patch.updatedAt = new Date();
    patch.updatedBy = userId;

    const updated = await this.db
      .update(presalesDoc)
      .set(patch)
      .where(eq(presalesDoc.id, id))
      .returning({ id: presalesDoc.id });
    if (updated.length === 0) throw new NotFoundException('资料不存在或已被删除');

    return this.getById(id);
  }

  async remove(id: string): Promise<{ id: string }> {
    const removed = await this.db
      .delete(presalesDoc)
      .where(eq(presalesDoc.id, id))
      .returning({ id: presalesDoc.id });
    if (removed.length === 0) throw new NotFoundException('资料不存在或已被删除');
    return { id };
  }

  async buildAiContext(
    question: string,
    docIds?: string[],
    mode?: 'question' | 'solution',
  ): Promise<AiContextResponse> {
    const isRecommendIntent: boolean =
      mode === 'solution' || RECOMMEND_INTENT_PATTERN.test(question);
    const docLimit: number = isRecommendIntent
      ? RECOMMEND_DOC_LIMIT
      : DEFAULT_DOC_LIMIT;
    const [product, docs, catalogContext] = await Promise.all([
      this.productContext.build(question),
      this.findDocsForQuestion(question, docIds, docLimit),
      isRecommendIntent
        ? this.paramMatrix.buildCatalogContext(question)
        : Promise.resolve(''),
    ]);

    const accessory: AccessoryDetection | null =
      detectAccessoryCompatibility(question);
    const accessoryContext: string =
      accessory === null
        ? ''
        : renderAccessoryContext(
            accessory,
            await this.loadAccessorySubstitutes(accessory.categories),
          );

    const systemVersionContext: string = detectSystemVersionQuestion(question)
      ? renderSystemVersionContext(
          await this.loadJetpackUbuntuMap(),
          product.products.map((item: AiContextProduct) => ({
            sku: item.sku,
            productName: item.productName,
          })),
        )
      : '';

    const boardSections: BoardLibrarySection[] =
      detectBoardFileIntent(question)
        ? product.products.length > 0
          ? await this.boardLibrary.matchForProducts(
              product.products.map((item: AiContextProduct) => ({
                sku: item.sku,
                productName: item.productName,
              })),
            )
          : await this.boardLibrary.matchFromQuestion(question)
        : [];
    const boardContext: string = renderBoardLibraryContext(
      boardSections,
      product.products.map((item: AiContextProduct) => ({
        sku: item.sku,
        productName: item.productName,
      })),
    );
    const docFinderResult: DocFinderResult = detectBoardFileIntent(question)
      ? await this.docFinder.build(question, boardContext.length === 0)
      : { text: '', links: [] };
    const docFinderContext: string = docFinderResult.text;
    const knowledgeContext: string = await this.knowledgeCard.buildContext(
      question,
      product.products.map((item: AiContextProduct) => ({
        sku: item.sku,
        productName: item.productName,
      })),
    );

    const narrowedDocs: PresalesDoc[] =
      docIds && docIds.length > 0
        ? docs
        : product.linkResolved && !product.matched
          ? narrowDocsByName(docs, [product.linkProductName])
          : narrowDocsByProducts(docs, product.products, question);
    const inLineDocs: PresalesDoc[] = narrowedDocs.filter(
      (doc: PresalesDoc) => doc.inProductLine === true,
    );
    const relevantDocs: PresalesDoc[] =
      isRecommendIntent &&
      (!docIds || docIds.length === 0) &&
      inLineDocs.length > 0
        ? inLineDocs
        : narrowedDocs;

    const docContext: string = relevantDocs
      .map(renderDocForAi)
      .join('\n\n');

    const linkSnapshot: LinkPageSnapshot | null = product.linkSnapshot;
    const linkCovered: boolean = linkSnapshot
      ? await this.isLinkedProductCovered(linkSnapshot)
      : true;
    if (linkSnapshot && !linkCovered) {
      await this.recordLinkCandidate(question, linkSnapshot);
    }
    const linkCandidateContext: string =
      linkSnapshot && !linkCovered ? LINK_CANDIDATE_RULE : '';

    const matrixContext: string =
      product.linkResolved && !product.matched
        ? ''
        : await this.paramMatrix.buildContext({
            question: product.matched ? '' : question,
            modelNames: product.matched
              ? product.products.map(
                  (item: AiContextProduct) => item.productName,
                )
              : [
                  ...relevantDocs
                    .map((doc: PresalesDoc) => doc.model?.trim() ?? '')
                    .filter((model: string) => model.length > 0),
                  ...product.products.map(
                    (item: AiContextProduct) => item.productName,
                  ),
                ],
            skus: product.products.map((item: AiContextProduct) => item.sku),
          });

    const productContext: string = [
      product.text,
      knowledgeContext,
      linkCandidateContext,
      catalogContext,
      matrixContext,
      docContext.length > 0 ? SKU_USAGE_RULE : '',
      docContext,
      accessoryContext,
      systemVersionContext,
      boardContext,
      docFinderContext,
    ]
      .filter((part: string) => part.length > 0)
      .join('\n\n');

    if (productContext.length === 0) {
      throw new BadRequestException('没有可用的产品技术资料，请先在资料库录入');
    }

    const context: string = [
      ANSWER_STRUCTURE_RULE,
      REASONING_RULES,
      productContext,
    ].join('\n\n');

    return {
      context,
      docs: relevantDocs.map((doc: PresalesDoc) => ({
        id: doc.id,
        name: doc.name,
        category: doc.category,
        model: doc.model,
        sku: doc.sku,
      })),
      products: product.products,
      docLinks: docFinderResult.links,
    };
  }

  /** 链接页产品是否已经在资料库（同链接或同名产品） */
  private async isLinkedProductCovered(
    snapshot: LinkPageSnapshot,
  ): Promise<boolean> {
    const conditions: SQL[] = [eq(presalesDoc.productUrl, snapshot.url)];
    const name: string = (snapshot.productName ?? '').trim();
    if (name.length >= 6) {
      const pattern: string = `%${name.slice(0, 30)}%`;
      const nameCondition = or(
        ilike(presalesDoc.name, pattern),
        ilike(presalesDoc.model, pattern),
      );
      if (nameCondition) conditions.push(nameCondition);
    }
    const rows: { id: string }[] = await this.db
      .select({ id: presalesDoc.id })
      .from(presalesDoc)
      .where(or(...conditions))
      .limit(1);
    return rows.length > 0;
  }

  /** 页面可读但资料库未收录：登记待审核资料，失败不影响作答 */
  private async recordLinkCandidate(
    question: string,
    snapshot: LinkPageSnapshot,
  ): Promise<void> {
    try {
      await this.linkCandidate.record({
        link: {
          url: snapshot.url,
          productName: snapshot.productName,
          sku: snapshot.sku,
        },
        page: {
          title: snapshot.title,
          partList: snapshot.partList,
          documents: snapshot.documents,
        },
        specs: snapshot.specRows,
        question,
      });
    } catch (error) {
      this.logger.warn(
        `link candidate record failed: url=${snapshot.url} reason=${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  /** JetPack 大版本 → Ubuntu 版本的官方对照 */
  private async loadJetpackUbuntuMap(): Promise<JetpackUbuntuRow[]> {
    const rows: JetpackUbuntuRow[] = await this.db
      .select({
        jetpackMajor: jetpackUbuntuMap.jetpackMajor,
        ubuntuVersion: jetpackUbuntuMap.ubuntuVersion,
        supportedDevices: jetpackUbuntuMap.supportedDevices,
        note: jetpackUbuntuMap.note,
      })
      .from(jetpackUbuntuMap)
      .orderBy(jetpackUbuntuMap.sortOrder);
    return rows;
  }

  /** 第三方配件问题的平替配件（当前品类） */
  private async loadAccessorySubstitutes(
    categories: string[],
  ): Promise<AccessorySubstitute[]> {
    if (categories.length === 0) return [];
    const rows: AccessorySubstitute[] = await this.db
      .select({
        category: accessorySubstitute.category,
        productName: accessorySubstitute.productName,
        productUrl: accessorySubstitute.productUrl,
        specNote: accessorySubstitute.specNote,
      })
      .from(accessorySubstitute)
      .where(
        and(
          inArray(accessorySubstitute.category, categories),
          eq(accessorySubstitute.status, 'active'),
        ),
      )
      .orderBy(accessorySubstitute.sortOrder);
    return rows;
  }

  private async findDocsForQuestion(
    question: string,
    docIds?: string[],
    limit: number = DEFAULT_DOC_LIMIT,
  ): Promise<PresalesDoc[]> {
    if (docIds && docIds.length > 0) {
      const rows: DocRow[] = await this.db
        .select(docColumns)
        .from(presalesDoc)
        .where(inArray(presalesDoc.id, docIds))
        .limit(6);
      return this.attachSkus(rows);
    }

    const rows: DocRow[] = await this.db
      .select(docColumns)
      .from(presalesDoc)
      .where(eq(presalesDoc.status, 'published'))
      .orderBy(desc(presalesDoc.updatedAt))
      .limit(40);
    const docs: PresalesDoc[] = await this.attachSkus(rows);
    return this.rankWithInLineFirst(docs, question, limit);
  }

  /**
   * 本团队产品线的资料必须出现在上下文里：能力型 / 选型型问题（如「能同时跑 ASR 和视觉模型的盒子」）
   * 与资料原文几乎没有字面重合，纯 bigram 排序会把本线资料整段丢掉，
   * AI 只剩非本产品线资料可用，结论必然变成「我们没有对应产品」。
   */
  private rankWithInLineFirst(
    docs: PresalesDoc[],
    question: string,
    limit: number,
  ): PresalesDoc[] {
    const inLine: PresalesDoc[] = docs.filter(
      (doc: PresalesDoc) => doc.inProductLine,
    );
    if (inLine.length === 0) {
      return rankDocsByQuestion(docs, question).slice(0, limit);
    }

    const others: PresalesDoc[] = docs.filter(
      (doc: PresalesDoc) => !doc.inProductLine,
    );
    const rankedInLine: PresalesDoc[] = rankDocsByQuestion(
      inLine,
      question,
    ).slice(0, IN_LINE_DOC_LIMIT);
    const rankedOthers: PresalesDoc[] = rankDocsByQuestion(others, question);
    return [...rankedInLine, ...rankedOthers].slice(0, limit);
  }
}
