import {
  BadGatewayException,
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { CapabilityService } from '@lark-apaas/fullstack-nestjs-core';
import { DRIZZLE_DATABASE, type PostgresJsDatabase } from '@lark-apaas/fullstack-nestjs-core';
import { and, desc, eq, gte, ilike, inArray, or, sql } from 'drizzle-orm';

import type {
  ConsistencyCandidate,
  ConsistencyCheckRequest,
  ConsistencyCheckResult,
  ConsistencyIssue,
  ConsistencyIssueKind,
  ConsistencyIssueListQuery,
  ConsistencyIssueListResponse,
  ConsistencyIssueStatus,
  ConsistencyOrigin,
  ConsistencySourceType,
  ConsistencySummary,
  DocCategory,
  FaqConflictCheckResult,
  MatrixModel,
  MatrixTableData,
  ResolveConsistencyIssueRequest,
} from '@shared/api.interface';
import {
  CONSISTENCY_SOURCE_LABELS,
  DOC_CATEGORY_LABELS,
  isConsistencyIssueStatus,
  isConsistencySourceType,
} from '@shared/api.interface';

import {
  faqItems,
  presalesConsistencyIssue,
  presalesDoc,
} from '@server/database/schema';

import { collectStreamText } from '../rag/capability-stream';
import { ParamMatrixService } from './param-matrix.service';
import { PresalesDocService } from './presales-doc.service';
import {
  hasSpecParam,
  hasSpecValue,
  inferCategory,
  normalizeText,
  paramsMatch,
  parseSpecLines,
  renderSourceBlock,
  replaceSpecValue,
  sanitizeParamName,
  valuesMatch,
} from './consistency-parse';
import type { SourceRow, SpecLine } from './consistency-parse';
import { SkuService } from '../sku/sku.service';
import { ProductSpecService } from '../sku/product-spec.service';
import type { PageSnapshot } from '../sku/product-spec.service';

const AI_INSTANCE_ID = 'presales_answer_generator';
const AI_TIMEOUT_MS = 90000;
const MAX_SOURCE_ROWS = 80;
const MAX_AI_INPUT_CHARS = 20000;
const MAX_AUTO_ROWS = 20;
const MAX_PRODUCT_NAME_CHARS = 60;
const MAX_SPEC_TEXT_ROWS = 60;
const MAX_NAME_CHARS = 120;
const MAX_LIST_PAGE_SIZE = 50;
const AUTO_FILLED_DAYS = 7;
const MAX_FAQ_BULK = 20;
const MAX_FAQ_TEXT_CHARS = 6000;
const MAX_FAQ_MISSING = 10;
const MAX_FAQ_PARAM_CHARS = 40;
const MAX_FAQ_VALUE_CHARS = 300;
/** 矩阵里的元信息（不是技术参数），不参与比对，也不写入资料技术参数 */
const SKIP_MATRIX_GROUPS = new Set([
  '产品形态',
  '产品定位',
  '应用领域',
  '兼容性',
]);

interface AiConflict {
  param: string;
  docValue: string;
  sourceValue: string;
}

interface AiMissing {
  param: string;
  sourceValue: string;
}

interface AiCompareResult {
  conflicts: AiConflict[];
  missing: AiMissing[];
}

interface AiFaqConflict {
  param: string;
  faqValue: string;
  docValue: string;
}

interface AiFaqMissing {
  param: string;
  value: string;
}

interface FaqCompareResult {
  conflicts: AiFaqConflict[];
  missing: AiFaqMissing[];
}

type ValueRelation = 'same' | 'conflict' | 'unknown';

const NUMBER_TOKEN_PATTERN = /\d+(?:\.\d+)?/g;

const numberTokens = (value: string): Set<string> => {
  const found: RegExpMatchArray | null = value.match(NUMBER_TOKEN_PATTERN);
  return new Set(
    (found ?? []).map((token: string) => token.replace(/^0+(?=\d)/, '')),
  );
};

interface FaqRow {
  id: string;
  question: string;
  answer: string;
}

interface DocRow {
  id: string;
  name: string;
  model: string | null;
  category: string;
  specs: string | null;
  status: string;
  inProductLine: boolean;
  productUrl: string | null;
}

interface IssueRow {
  id: string;
  sku: string | null;
  productName: string;
  productUrl: string | null;
  kind: string;
  origin: string;
  faqId: string | null;
  faqQuestion: string | null;
  paramName: string;
  docId: string | null;
  docValue: string | null;
  docLocation: string | null;
  sourceLabel: string | null;
  sourceValue: string | null;
  sourceLocation: string | null;
  sourceUrl: string | null;
  status: string;
  checkedAt: Date;
  resolvedAt: Date | null;
  resolvedBy: string | null;
}

const SYSTEM_PROMPT = `你是产品技术资料一致性核对助手。输入是同一产品的三部分数据：
【商详页规格】官方商详页 Specification 原文（最权威）；
【参数对比表】公司内部参数矩阵；
【资料库参数】现有资料条目的技术参数，每行“参数名：值”，带资料编号。

任务：找出「资料库参数」与官方来源之间的取值不一致（conflicts），以及官方来源里有、资料库完全没有对应参数的项（missing）。

规则：
1. 只有语义明显是同一参数时才对齐（如 AI Performance / AI 性能 / 算力；Ethernet / 网口 / RJ45 千兆网口；Storage / 存储 / 硬盘）。
2. 单位换算后相同的值不算冲突（如 1024GB 与 1TB、0.26kg 与 260g）；写法差异但含义相同不算冲突。
3. docValue 与 sourceValue 必须逐字复制输入中出现的值，禁止改写、换算、合并或编造；param 用输入里出现的参数名。
4. missing 只报官方来源中存在、资料库确实没有对应参数的项；资料库有而官方来源没有的不要报。
5. 官方来源里带 *、需另配、optional、module 等说明的，按原文报，不要把“需要另配模块”判定成冲突。
6. 只要同一参数两侧数值/结论不同就必须报 conflict（如 999 TOPS 与 100 TOPS、JetPack 5.1.1 与 5.1.3、1 个网口与 2 个网口），宁多报不少报，人工会逐条确认。
7. 只输出 JSON，不要解释。格式：
{"conflicts":[{"param":"参数名","docValue":"资料库值","sourceValue":"官方来源值"}],"missing":[{"param":"参数名","sourceValue":"官方来源值"}]}
没有发现时输出 {"conflicts":[],"missing":[]}。`;

const FAQ_SYSTEM_PROMPT = `你是产品技术资料一致性核对助手。输入是一段已收录的 FAQ 问答，以及资料库中该产品的技术参数（每行“参数名：值”）。

任务一：找出 FAQ 回答问题中与资料库参数取值不一致的地方（conflicts）。
任务二：找出 FAQ 回答里明确给出、但资料库中完全没有这个参数的地方（missing）。

规则：
1. 只有语义明显是同一参数时才对齐（如 AI Performance / AI 性能 / 算力；Ethernet / 网口 / RJ45 千兆网口；Storage / 存储 / 硬盘；预装系统 / JetPack / L4T）。
2. 单位换算后相同的值不算冲突（如 1024GB 与 1TB、0.26kg 与 260g）；写法差异但含义相同不算冲突。
3. faqValue 必须逐字复制 FAQ 问答中出现的值，docValue 必须逐字复制资料库中该参数的值，禁止改写、换算、合并或编造。
4. 只报 FAQ 里明确给出的参数取值；FAQ 没提到的参数不要报；资料库里没有对应参数的不要报。
5. 只要同一参数两侧数值/结论不同就必须报 conflict（如 999 TOPS 与 100 TOPS、JetPack 5.1.1 与 5.1.3、1 个网口与 2 个网口），宁多报不少报，人工会逐条确认。
6. FAQ 回答里介绍其它产品、或回答本身是产品推荐/对比时，只有明确指向资料库该产品的那一句参数才参与比对；不确定属于哪个产品的参数不要报。
7. 【任务二】只在资料库完全没有该参数时列入 missing（参数名不存在，不是取值不同）；资料库已有该参数但值不同属于任务一。value 必须逐字复制 FAQ 里该参数的取值，禁止改写、换算或合并。
8. missing 只收明确属于资料库该产品、可独立写成一行的参数（如“抗振动：5Grms”），不含推荐语、价格、交期、主观评价；分母不明的描述、整段操作步骤不要列入。
9. 只输出 JSON，不要解释。格式：
{"conflicts":[{"param":"参数名","faqValue":"FAQ里的值","docValue":"资料库值"}],"missing":[{"param":"参数名","value":"FAQ里的值"}]}
没有发现时输出 {"conflicts":[],"missing":[]}。`;

const mapIssue = (  row: IssueRow,
  docNames: Map<string, string>,
): ConsistencyIssue => ({
  id: row.id,
  sku: row.sku,
  productName: row.productName,
  productUrl: row.productUrl,
  kind: (row.kind === 'missing' ? 'missing' : 'conflict') as ConsistencyIssueKind,
  origin: (row.origin === 'faq' ? 'faq' : 'doc') as ConsistencyOrigin,
  faqId: row.faqId,
  faqQuestion: row.faqQuestion,
  paramName: row.paramName,
  docId: row.docId,
  docName: row.docId ? docNames.get(row.docId) ?? null : null,
  docValue: row.docValue,
  docLocation: row.docLocation,
  sourceType: (isConsistencySourceType(row.sourceLabel ?? '')
    ? row.sourceLabel
    : 'sheet') as ConsistencySourceType,
  sourceValue: row.sourceValue,
  sourceLocation: row.sourceLocation,
  sourceUrl: row.sourceUrl,
  status: (isConsistencyIssueStatus(row.status) ? row.status : 'pending') as ConsistencyIssueStatus,
  checkedAt: row.checkedAt.toISOString(),
  resolvedAt: row.resolvedAt ? row.resolvedAt.toISOString() : null,
  resolvedBy: row.resolvedBy,
});

@Injectable()
export class PresalesConsistencyService {
  private readonly logger = new Logger(PresalesConsistencyService.name);

  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
    @Inject(CapabilityService) private readonly capabilityService: CapabilityService,
    private readonly docService: PresalesDocService,
    private readonly productSpecService: ProductSpecService,
    private readonly paramMatrix: ParamMatrixService,
    private readonly skuService: SkuService,
  ) {}

  /** 检测一个产品：商详页 / 参数对比表 vs 资料库，冲突留待确认，缺失直接补进资料库 */
  async check(
    request: ConsistencyCheckRequest,
    userId: string,
  ): Promise<ConsistencyCheckResult> {
    const target = await this.resolveTarget(request);
    const docs: DocRow[] = await this.loadDocs();
    const matchedDocs: DocRow[] = this.matchDocs(docs, target.productName);
    const matrix: { model: MatrixModel | null; rows: SourceRow[] } =
      await this.loadMatrixRows(target.productName, target.sku);

    const sheetRows: SourceRow[] = await this.loadSheetRows(
      target.productUrl,
      target.fullName ?? target.productName,
      target.sku,
    );
    const sourceRows: SourceRow[] = [...sheetRows, ...matrix.rows];
    if (sourceRows.length === 0) {
      throw new BadRequestException(
        '没有可用的官方来源数据：该产品缺少商详页或参数对比表记录，无法比对',
      );
    }

    const compared = await this.compare(sourceRows, matchedDocs);
    const declared = compared
      ? { conflicts: compared.conflicts, missing: compared.missing }
      : { conflicts: [], missing: [] };
    if (!compared) {
      throw new BadGatewayException('资料一致性比对服务暂时不可用，请稍后重试');
    }

    const conflictRows = this.buildConflicts(declared.conflicts, sourceRows, matchedDocs);
    const missingRows = this.buildMissing(declared.missing, sourceRows, matchedDocs);
    const autoResult = await this.autoFill(
      target,
      matchedDocs,
      missingRows,
      sheetRows,
      matrix.rows,
      matrix.model !== null,
      userId,
    );

    const existingFilled: {
      paramName: string;
      sourceValue: string | null;
    }[] = await this.db
      .select({
        paramName: presalesConsistencyIssue.paramName,
        sourceValue: presalesConsistencyIssue.sourceValue,
      })
      .from(presalesConsistencyIssue)
      .where(
        and(
          eq(presalesConsistencyIssue.productName, target.productName),
          eq(presalesConsistencyIssue.status, 'auto_filled'),
        ),
      );
    const filledKeys: Set<string> = new Set(
      existingFilled.map(
        (row) =>
          `${normalizeText(row.paramName)}|${normalizeText(row.sourceValue ?? '')}`,
      ),
    );

    const newAutoRows = autoResult.rows.filter(
      (item) =>
        !filledKeys.has(
          `${normalizeText(item.paramName)}|${normalizeText(item.source.value)}`,
        ),
    );

    const issueValues: (typeof presalesConsistencyIssue.$inferInsert)[] = [
      ...conflictRows.map((item) => ({
        sku: target.sku,
        productName: target.productName,
        productUrl: target.productUrl,
        kind: 'conflict',
        paramName: item.paramName,
        docId: item.docId,
        docValue: item.docValue,
        docLocation: item.docLocation,
        sourceLabel: item.source.type,
        sourceValue: item.source.value,
        sourceLocation: item.source.location,
        sourceUrl: item.source.url,
        status: 'pending',
        checkedAt: new Date(),
      })),
      ...newAutoRows
        .map((item) => ({
        sku: target.sku,
        productName: target.productName,
        productUrl: target.productUrl,
        kind: 'missing',
        paramName: item.paramName,
        docId: autoResult.docId,
        docValue: null,
        docLocation: autoResult.docId
          ? `《${autoResult.docName ?? target.productName}》· 技术参数`
          : null,
        sourceLabel: item.source.type,
        sourceValue: item.source.value,
        sourceLocation: item.source.location,
        sourceUrl: item.source.url,
        status: 'auto_filled',
        checkedAt: new Date(),
        })),
    ];

    // 待确认冲突每次都按本次检测重建；自动补充记录作为历史保留，便于追溯补了什么
    await this.db
      .delete(presalesConsistencyIssue)
      .where(
        and(
          eq(presalesConsistencyIssue.productName, target.productName),
          eq(presalesConsistencyIssue.status, 'pending'),
        ),
      );
    if (issueValues.length > 0) {
      await this.db.insert(presalesConsistencyIssue).values(issueValues);
    }

    const stored: IssueRow[] = await this.db
      .select()
      .from(presalesConsistencyIssue)
      .where(
        and(
          eq(presalesConsistencyIssue.productName, target.productName),
          inArray(presalesConsistencyIssue.status, ['pending', 'auto_filled']),
        ),
      )
      .orderBy(desc(presalesConsistencyIssue.checkedAt));
    const docNames: Map<string, string> = new Map(
      matchedDocs.map((doc: DocRow) => [doc.id, doc.name]),
    );
    if (autoResult.docId && autoResult.docName) {
      docNames.set(autoResult.docId, autoResult.docName);
    }
    const issues: ConsistencyIssue[] = stored.map((row: IssueRow) =>
      mapIssue(row, docNames),
    );

    return {
      productName: target.productName,
      sku: target.sku,
      conflicts: issues.filter((item: ConsistencyIssue) => item.kind === 'conflict'),
      missing: issues.filter((item: ConsistencyIssue) => item.kind === 'missing'),
      autoFilled: newAutoRows.length,
      checkedSources: [
        sheetRows.length > 0 ? CONSISTENCY_SOURCE_LABELS.sheet : '',
        matrix.rows.length > 0 ? CONSISTENCY_SOURCE_LABELS.matrix : '',
      ].filter((item: string) => item.length > 0),
      docIds: autoResult.docId
        ? [autoResult.docId]
        : matchedDocs.map((doc: DocRow) => doc.id),
      note: autoResult.note,
    };
  }

  async summary(): Promise<ConsistencySummary> {
    const since: Date = new Date(
      Date.now() - AUTO_FILLED_DAYS * 24 * 60 * 60 * 1000,
    );
    const [pending] = await this.db
      .select({ count: sql<number>`count(*)::int` })
      .from(presalesConsistencyIssue)
      .where(eq(presalesConsistencyIssue.status, 'pending'));
    const [pendingFaq] = await this.db
      .select({ count: sql<number>`count(*)::int` })
      .from(presalesConsistencyIssue)
      .where(
        and(
          eq(presalesConsistencyIssue.status, 'pending'),
          eq(presalesConsistencyIssue.origin, 'faq'),
        ),
      );
    const [filled] = await this.db
      .select({ count: sql<number>`count(*)::int` })
      .from(presalesConsistencyIssue)
      .where(
        and(
          eq(presalesConsistencyIssue.status, 'auto_filled'),
          gte(presalesConsistencyIssue.checkedAt, since),
        ),
      );
    const [latest] = await this.db
      .select({ checkedAt: presalesConsistencyIssue.checkedAt })
      .from(presalesConsistencyIssue)
      .orderBy(desc(presalesConsistencyIssue.checkedAt))
      .limit(1);

    return {
      pendingConflicts: Number(pending?.count ?? 0),
      pendingFaqConflicts: Number(pendingFaq?.count ?? 0),
      autoFilled: Number(filled?.count ?? 0),
      lastCheckedAt: latest?.checkedAt ? latest.checkedAt.toISOString() : null,
    };
  }

  async list(query: ConsistencyIssueListQuery): Promise<ConsistencyIssueListResponse> {
    const page: number = Math.max(1, Number(query.page) || 1);
    const pageSize: number = Math.min(
      MAX_LIST_PAGE_SIZE,
      Math.max(1, Number(query.pageSize) || 20),
    );
    const conditions = [];
    if (query.status) {
      conditions.push(eq(presalesConsistencyIssue.status, query.status));
    }
    if (query.origin) {
      conditions.push(eq(presalesConsistencyIssue.origin, query.origin));
    }
    if (query.keyword && query.keyword.trim()) {
      const pattern: string = `%${query.keyword.trim()}%`;
      conditions.push(
        or(
          ilike(presalesConsistencyIssue.productName, pattern),
          ilike(presalesConsistencyIssue.paramName, pattern),
        ),
      );
    }
    const where = conditions.length > 0 ? and(...conditions) : undefined;

    const [countRow] = await this.db
      .select({ count: sql<number>`count(*)::int` })
      .from(presalesConsistencyIssue)
      .where(where);
    const rows: IssueRow[] = await this.db
      .select()
      .from(presalesConsistencyIssue)
      .where(where)
      .orderBy(desc(presalesConsistencyIssue.checkedAt))
      .limit(pageSize)
      .offset((page - 1) * pageSize);

    const docIds: string[] = Array.from(
      new Set(
        rows
          .map((row: IssueRow) => row.docId)
          .filter((id: string | null): id is string => Boolean(id)),
      ),
    );
    const docNames: Map<string, string> = new Map();
    if (docIds.length > 0) {
      const docs: { id: string; name: string }[] = await this.db
        .select({ id: presalesDoc.id, name: presalesDoc.name })
        .from(presalesDoc)
        .where(inArray(presalesDoc.id, docIds));
      docs.forEach((doc: { id: string; name: string }) =>
        docNames.set(doc.id, doc.name),
      );
    }

    return {
      items: rows.map((row: IssueRow) => mapIssue(row, docNames)),
      total: Number(countRow?.count ?? 0),
      page,
      pageSize,
    };
  }

  /** 可检测产品：参数对比表整机产品列 + 已录入资料的产品 */
  async candidates(): Promise<ConsistencyCandidate[]> {
    const [table, docs] = await Promise.all([
      this.paramMatrix.getTable({ tableKey: 'whole' }),
      this.loadDocs(),
    ]);

    const result: ConsistencyCandidate[] = [];
    const seen: Set<string> = new Set();
    for (const model of table.models) {
      const key: string = normalizeText(model.model);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      result.push({
        sku: model.variants[0]?.sku || null,
        productName: model.model,
        productUrl: null,
        docCount: docs.filter((doc: DocRow) =>
          this.docMatches(doc, model.model),
        ).length,
        source: 'matrix',
      });
    }
    for (const doc of docs) {
      const name: string = (doc.model || doc.name).trim();
      const key: string = normalizeText(name);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      result.push({
        sku: null,
        productName: name,
        productUrl: doc.productUrl,
        docCount: 1,
        source: 'doc',
      });
    }
    return result.slice(0, 100);
  }

  /** 人工确认：采用来源值更新资料，或保留资料库值 */
  async resolve(
    id: string,
    dto: ResolveConsistencyIssueRequest,
    userId: string,
  ): Promise<ConsistencyIssue> {
    const [issue] = await this.db
      .select()
      .from(presalesConsistencyIssue)
      .where(eq(presalesConsistencyIssue.id, id))
      .limit(1);
    if (!issue) throw new NotFoundException('该问题不存在或已被删除');
    if (issue.status !== 'pending') {
      throw new BadRequestException('该问题已处理，请刷新列表');
    }

    // FAQ 冲突是自由文本，不在这里自动改写回答，人工修完点「已修正」
    if (dto.action === 'accept' && issue.origin !== 'faq') {
      if (!issue.docId) throw new BadRequestException('该问题没有关联资料');
      const doc = await this.docService.getById(issue.docId);
      const value: string = (dto.value ?? issue.sourceValue ?? '').trim();
      if (!value) throw new BadRequestException('没有可写入的值');
      const nextSpecs: string = replaceSpecValue(
        doc.specs,
        issue.paramName,
        value,
      );
      await this.docService.update(issue.docId, { specs: nextSpecs }, userId);
    }

    const [updated] = await this.db
      .update(presalesConsistencyIssue)
      .set({
        status: dto.action === 'accept' ? 'applied' : 'ignored',
        resolvedAt: new Date(),
        resolvedBy: userId,
        updatedAt: new Date(),
      })
      .where(eq(presalesConsistencyIssue.id, id))
      .returning();
    if (!updated) throw new NotFoundException('该问题不存在或已被删除');

    const docNames: Map<string, string> = new Map();
    if (updated.docId) {
      const doc = await this.docService.getById(updated.docId);
      docNames.set(doc.id, doc.name);
    }
    return mapIssue(updated, docNames);
  }

  private async resolveTarget(request: ConsistencyCheckRequest): Promise<{
    sku: string | null;
    productName: string;
    fullName: string | null;
    productUrl: string | null;
  }> {
    const sku: string = (request.sku ?? '').trim();
    if (sku) {
      const row = await this.skuService.findRowBySku(sku);
      if (row) {
        const rawName: string = (row.productName ?? '').trim() || sku;
        return {
          sku,
          productName: this.shortProductName(rawName),
          fullName: rawName,
          productUrl: row.productUrl ?? (request.productUrl ?? null),
        };
      }
    }
    const url: string = (request.productUrl ?? '').trim();
    if (url) {
      const page: PageSnapshot = await this.productSpecService.loadPage(url);
      const fullName: string = (
        page.productName ??
        page.title ??
        ''
      ).trim();
      const name: string = this.shortProductName(
        (request.productName ?? '').trim() || fullName,
      );
      if (page.fetched && name) {
        return {
          sku: sku || page.sku || null,
          productName: name,
          fullName: fullName || name,
          productUrl: page.url || url,
        };
      }
    }
    const productName: string = this.shortProductName(
      (request.productName ?? '').trim(),
    );
    if (!productName) {
      throw new BadRequestException('请提供要检测的产品名称、SKU 或商详页链接');
    }
    return {
      sku: sku || null,
      productName,
      fullName: productName,
      productUrl: url || null,
    };
  }

  private async loadDocs(): Promise<DocRow[]> {
    return this.db
      .select({
        id: presalesDoc.id,
        name: presalesDoc.name,
        model: presalesDoc.model,
        category: presalesDoc.category,
        specs: presalesDoc.specs,
        status: presalesDoc.status,
        inProductLine: presalesDoc.inProductLine,
        productUrl: presalesDoc.productUrl,
      })
      .from(presalesDoc)
      .limit(500);
  }

  /** 长标题只保留型号所在的第一段，便于展示与资料对齐 */
  private shortProductName(value: string): string {
    const head: string = value
      .split(/\s+[-–—]\s*(?=[A-Z\u4e00-\u9fa5])/)[0]
      .trim();
    const name: string = head || value.trim();
    return name.slice(0, MAX_PRODUCT_NAME_CHARS).trim();
  }

  /** 同型号资料：归一化后相等；或含型号编号且互相包含；或只差无数字的说明后缀 */
  private sameProductName(target: string, value: string): boolean {
    if (!target || !value || value.length < 6) return false;
    if (target === value) return true;
    const hasModelNumber: boolean = /[a-z]{1,4}\d{3,4}/i.test(value);
    if (
      hasModelNumber &&
      (target.includes(value) || value.includes(target))
    ) {
      return true;
    }
    const shorter: string = target.length <= value.length ? target : value;
    const longer: string = target.length <= value.length ? value : target;
    if (!longer.startsWith(shorter)) return false;
    return !/[0-9]/.test(longer.slice(shorter.length));
  }

  private docMatches(doc: DocRow, productName: string): boolean {
    const target: string = normalizeText(productName);
    if (!target) return false;
    const candidates: string[] = [doc.model ?? '', doc.name].map(
      (value: string) => normalizeText(value),
    );
    return candidates.some((value: string) =>
      this.sameProductName(target, value),
    );
  }

  private matchDocs(docs: DocRow[], productName: string): DocRow[] {
    const matched: DocRow[] = docs.filter((doc: DocRow) =>
      this.docMatches(doc, productName),
    );
    return matched.sort((a: DocRow, b: DocRow) => {
      const rank = (doc: DocRow): number => {
        let score = 0;
        if (doc.status === 'published') score += 4;
        if (doc.inProductLine) score += 2;
        if (doc.specs) score += 1;
        return score;
      };
      return rank(b) - rank(a);
    });
  }

  private async loadSheetRows(
    productUrl: string | null,
    productName: string,
    sku: string | null,
  ): Promise<SourceRow[]> {
    let url: string = (productUrl ?? '').trim();
    if (!url && sku) {
      const row = await this.skuService.findRowBySku(sku);
      url = (row?.productUrl ?? '').trim();
    }
    if (!url) return [];

    const page: PageSnapshot = await this.productSpecService.loadPage(url);
    if (!page.fetched) return [];

    return this.productSpecService
      .specsFor(page, productName)
      .slice(0, MAX_SOURCE_ROWS)
      .map((row) => ({
        param: row.label,
        value: row.value,
        type: 'sheet' as ConsistencySourceType,
        location: `商详页 Specification · ${row.label}`,
        url: page.url || url,
      }));
  }

  private async loadMatrixRows(
    productName: string,
    sku: string | null,
  ): Promise<{ model: MatrixModel | null; rows: SourceRow[] }> {
    const table: MatrixTableData = await this.paramMatrix.getTable({
      tableKey: 'whole',
    });
    const model: MatrixModel | null = this.matchMatrixModel(
      table.models,
      productName,
      sku,
    );
    if (!model) return { model: null, rows: [] };

    const rows: SourceRow[] = table.cells
      .filter((cell) => cell.productKey === model.productKey)
      .filter((cell) => !SKIP_MATRIX_GROUPS.has(cell.groupName))
      .map((cell) => {
        const param: string =
          cell.groupName && cell.groupName !== cell.paramName
            ? `${cell.groupName}/${cell.paramName}`
            : cell.paramName;
        return {
          param,
          value: cell.value,
          type: 'matrix' as ConsistencySourceType,
          location: `参数对比表·整机表·${param}`,
          url: null,
        };
      });
    return { model, rows: rows.slice(0, MAX_SOURCE_ROWS) };
  }

  private matchMatrixModel(
    models: MatrixModel[],
    productName: string,
    sku: string | null,
  ): MatrixModel | null {
    if (sku) {
      const bySku: MatrixModel | undefined = models.find((model: MatrixModel) =>
        model.variants.some((variant) => variant.sku === sku),
      );
      if (bySku) return bySku;
    }
    const target: string = normalizeText(productName);
    if (!target) return null;
    const ranked: { model: MatrixModel; length: number }[] = models
      .map((model: MatrixModel) => {
        const names: string[] = [
          model.model,
          ...model.variants.map((variant) => variant.name),
        ].map((name: string) => normalizeText(name));
        const hit: string | undefined = names.find(
          (name: string) =>
            name.length >= 8 && (target.includes(name) || name.includes(target)),
        );
        return { model, length: hit ? hit.length : 0 };
      })
      .filter((item) => item.length > 0)
      .sort((a, b) => b.length - a.length);
    return ranked[0]?.model ?? null;
  }

  private async compare(
    sourceRows: SourceRow[],
    docs: DocRow[],
  ): Promise<AiCompareResult | null> {
    const sheetRows: SourceRow[] = sourceRows.filter(
      (row: SourceRow) => row.type === 'sheet',
    );
    const matrixRows: SourceRow[] = sourceRows.filter(
      (row: SourceRow) => row.type === 'matrix',
    );

    const docBlock: string =
      docs.length === 0
        ? '【资料库参数】资料库中没有该产品的资料条目'
        : `【资料库参数】\n${docs
            .map((doc: DocRow) => {
              const lines: SpecLine[] = parseSpecLines(doc.specs);
              const body: string =
                lines.length > 0
                  ? lines
                      .slice(0, MAX_SOURCE_ROWS)
                      .map((line: SpecLine) => `  ${line.param}：${line.value}`)
                      .join('\n')
                  : '  （该资料没有可解析的技术参数）';
              return `- 资料#${doc.id}《${doc.name}》（${DOC_CATEGORY_LABELS[doc.category as DocCategory] ?? doc.category}）\n${body}`;
            })
            .join('\n')}`;

    const userContent: string = [
      renderSourceBlock('【商详页规格】', sheetRows, MAX_SOURCE_ROWS),
      renderSourceBlock('【参数对比表】', matrixRows, MAX_SOURCE_ROWS),
      docBlock,
    ]
      .join('\n\n')
      .slice(0, MAX_AI_INPUT_CHARS);

    const raw: string = await this.generate(userContent);
    return this.parseAiResult(raw);
  }

  /** 检测单条 FAQ：冲突留待人工确认，FAQ 里有而资料库缺的参数自动补进资料 */
  async checkFaq(
    faqId: string,
    operator?: string,
  ): Promise<FaqConflictCheckResult> {
    return this.runFaqCheck([faqId], operator);
  }

  /** 批量检测最近收录的 FAQ（上限 20 条） */
  async checkFaqBulk(operator?: string): Promise<FaqConflictCheckResult> {
    const rows: { id: string }[] = await this.db
      .select({ id: faqItems.id })
      .from(faqItems)
      .where(inArray(faqItems.status, ['approved', 'pending']))
      .orderBy(desc(faqItems.updatedAt))
      .limit(MAX_FAQ_BULK);
    return this.runFaqCheck(
      rows.map((row: { id: string }) => row.id),
      operator,
    );
  }

  /** 某条 FAQ 仍待人工确认的冲突 */
  async faqIssues(faqId: string): Promise<ConsistencyIssue[]> {
    const rows: IssueRow[] = await this.db
      .select()
      .from(presalesConsistencyIssue)
      .where(
        and(
          eq(presalesConsistencyIssue.faqId, faqId),
          eq(presalesConsistencyIssue.origin, 'faq'),
          eq(presalesConsistencyIssue.status, 'pending'),
        ),
      )
      .orderBy(desc(presalesConsistencyIssue.checkedAt));
    return rows.map((row: IssueRow) => mapIssue(row, new Map()));
  }

  private async runFaqCheck(
    faqIds: string[],
    operator?: string,
  ): Promise<FaqConflictCheckResult> {
    const docs: DocRow[] = await this.loadDocs();
    const result: FaqConflictCheckResult = {
      checked: 0,
      conflicts: [],
      autoFilled: 0,
      skipped: [],
    };
    for (const faqId of faqIds) {
      try {
        const issues: {
          conflicts: ConsistencyIssue[];
          autoFilled: number;
        } | null = await this.checkOneFaq(faqId, docs, operator);
        if (issues === null) {
          result.skipped.push(`${faqId}：问答中没有提到已录入资料的产品`);
          continue;
        }
        result.checked += 1;
        result.autoFilled += issues.autoFilled;
        result.conflicts.push(...issues.conflicts);
      } catch (error: unknown) {
        const reason: string =
          error instanceof Error ? error.message : String(error);
        this.logger.warn(`FAQ consistency check failed: ${reason}`);
        result.skipped.push(`${faqId}：检测失败（${reason}）`);
      }
    }
    return result;
  }

  /** 返回 null 表示问答中没有可对比的资料产品 */
  private async checkOneFaq(
    faqId: string,
    docs: DocRow[],
    operator?: string,
  ): Promise<{ conflicts: ConsistencyIssue[]; autoFilled: number } | null> {
    const rows: FaqRow[] = await this.db
      .select({
        id: faqItems.id,
        question: faqItems.question,
        answer: faqItems.answer,
      })
      .from(faqItems)
      .where(eq(faqItems.id, faqId))
      .limit(1);
    const faq: FaqRow | undefined = rows[0];
    if (!faq) throw new NotFoundException('FAQ 不存在');

    const matchedDocs: DocRow[] = this.matchDocsByText(
      docs,
      `${faq.question}\n${faq.answer}`,
    );
    if (matchedDocs.length === 0) return null;

    const compared: FaqCompareResult = await this.compareFaq(faq, matchedDocs);
    const values: (typeof presalesConsistencyIssue.$inferInsert)[] =
      this.buildFaqConflicts(compared.conflicts, matchedDocs, faq);
    const filled = await this.applyFaqMissing(
      compared.missing,
      matchedDocs,
      faq,
      operator ?? '',
    );

    await this.db
      .delete(presalesConsistencyIssue)
      .where(
        and(
          eq(presalesConsistencyIssue.faqId, faqId),
          eq(presalesConsistencyIssue.origin, 'faq'),
          eq(presalesConsistencyIssue.status, 'pending'),
        ),
      );
    const pendingValues = values.concat(filled.rows);
    if (pendingValues.length > 0) {
      await this.db.insert(presalesConsistencyIssue).values(pendingValues);
    }

    const stored: IssueRow[] = await this.db
      .select()
      .from(presalesConsistencyIssue)
      .where(
        and(
          eq(presalesConsistencyIssue.faqId, faqId),
          eq(presalesConsistencyIssue.origin, 'faq'),
          eq(presalesConsistencyIssue.status, 'pending'),
        ),
      )
      .orderBy(desc(presalesConsistencyIssue.checkedAt));
    const docNames: Map<string, string> = new Map(
      matchedDocs.map((doc: DocRow) => [doc.id, doc.name]),
    );
    return {
      conflicts: stored.map((row: IssueRow) => mapIssue(row, docNames)),
      autoFilled: filled.applied,
    };
  }

  /**
   * FAQ 里有、资料库完全没有的参数：回查 FAQ 原文后写入同产品资料，
   * 并留 auto_filled 记录（origin=faq）便于追溯是哪条 FAQ 学来的。
   */
  private async applyFaqMissing(
    items: AiFaqMissing[],
    docs: DocRow[],
    faq: FaqRow,
    operator: string,
  ): Promise<{
    rows: (typeof presalesConsistencyIssue.$inferInsert)[];
    applied: number;
  }> {
    const target: DocRow | undefined =
      docs.find((doc: DocRow) => doc.status === 'published') ?? docs[0];
    if (!target) return { rows: [], applied: 0 };

    const faqText: string = normalizeText(`${faq.question}\n${faq.answer}`);
    let specs: string = target.specs ?? '';
    const original: string = specs;
    const rows: (typeof presalesConsistencyIssue.$inferInsert)[] = [];
    const seen: Set<string> = new Set();

    for (const item of items.slice(0, MAX_FAQ_MISSING)) {
      const param: string = sanitizeParamName(item.param).slice(
        0,
        MAX_FAQ_PARAM_CHARS,
      );
      const value: string = item.value.trim().slice(0, MAX_FAQ_VALUE_CHARS);
      if (!param || !value) continue;
      // 防幻觉：值必须在 FAQ 原文里逐字出现
      if (!faqText.includes(normalizeText(value))) continue;
      // 任一资料已有该参数即交给冲突检测，不重复补
      if (docs.some((doc: DocRow) => hasSpecParam(doc.specs, param))) continue;
      if (hasSpecValue(specs, value)) continue;
      const key: string = normalizeText(param);
      if (seen.has(key)) continue;
      seen.add(key);

      const line: string = `${param}：${value}`;
      specs = specs.trim() ? `${specs.trimEnd()}\n${line}` : line;
      rows.push({
        sku: null,
        productName: (target.model || target.name).trim().slice(0, MAX_PRODUCT_NAME_CHARS),
        productUrl: target.productUrl,
        kind: 'missing',
        origin: 'faq',
        faqId: faq.id,
        faqQuestion: faq.question.slice(0, 500),
        paramName: param,
        docId: target.id,
        docValue: null,
        docLocation: null,
        sourceLabel: 'faq',
        sourceValue: value,
        sourceLocation: 'FAQ 回答',
        sourceUrl: null,
        status: 'auto_filled',
        checkedAt: new Date(),
      });
    }

    if (rows.length > 0 && specs !== original) {
      if (operator.trim()) {
        await this.docService.update(target.id, { specs }, operator);
      } else {
        // 无操作人（如后台批量）时不改写资料，避免审计列写空
        return { rows: [], applied: 0 };
      }
    }
    return { rows, applied: rows.length };
  }

  private async compareFaq(
    faq: FaqRow,
    docs: DocRow[],
  ): Promise<FaqCompareResult> {
    const docBlock: string = `【资料库参数】\n${docs
      .map((doc: DocRow) => {
        const lines: SpecLine[] = parseSpecLines(doc.specs);
        const body: string =
          lines.length > 0
            ? lines
                .slice(0, MAX_SOURCE_ROWS)
                .map((line: SpecLine) => `  ${line.param}：${line.value}`)
                .join('\n')
            : '  （该资料没有可解析的技术参数）';
        return `- 资料#${doc.id}《${doc.name}》（${DOC_CATEGORY_LABELS[doc.category as DocCategory] ?? doc.category}）\n${body}`;
      })
      .join('\n')}`;

    const userContent: string = [
      `【FAQ 问题】${faq.question.slice(0, 500)}`,
      `【FAQ 回答】\n${faq.answer.slice(0, MAX_FAQ_TEXT_CHARS)}`,
      docBlock,
    ]
      .join('\n\n')
      .slice(0, MAX_AI_INPUT_CHARS);

    const raw: string = await this.generate(userContent, FAQ_SYSTEM_PROMPT);
    return this.parseFaqResult(raw);
  }

  /** 只保留能在 FAQ 与资料里回查得道的冲突，防 AI 幻觉 */
  private buildFaqConflicts(
    items: AiFaqConflict[],
    docs: DocRow[],
    faq: FaqRow,
  ): (typeof presalesConsistencyIssue.$inferInsert)[] {
    const result: (typeof presalesConsistencyIssue.$inferInsert)[] = [];
    const seen: Set<string> = new Set();
    const faqText: string = normalizeText(`${faq.question}\n${faq.answer}`);
    const wholeTokens: Set<string> = numberTokens(`${faq.question}\n${faq.answer}`);
    for (const item of items) {
      const param: string = sanitizeParamName(item.param);
      const faqValue: string = item.faqValue.trim();
      if (!param || !faqValue) continue;
      if (!faqText.includes(normalizeText(faqValue))) continue;
      const hit = this.findDocLine(docs, param);
      if (!hit) continue;
      if (!valuesMatch(hit.line.value, item.docValue)) continue;
      // FAQ 里已同时写出资料值（如 32GB 200 TOPS、64GB 275 TOPS），说明多配置都提到了
      const docTokens: Set<string> = numberTokens(hit.line.value);
      if (
        docTokens.size > 0 &&
        Array.from(docTokens).every((token: string) => wholeTokens.has(token))
      ) {
        continue;
      }
      if (this.compareValues(faqValue, hit.line.value) !== 'conflict') continue;
      const key: string = `${hit.doc.id}|${normalizeText(param)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const productName: string = (hit.doc.model || hit.doc.name)
        .trim()
        .slice(0, MAX_PRODUCT_NAME_CHARS);
      result.push({
        sku: null,
        productName,
        productUrl: hit.doc.productUrl,
        kind: 'conflict',
        origin: 'faq',
        faqId: faq.id,
        faqQuestion: faq.question.slice(0, 500),
        paramName: param,
        docId: hit.doc.id,
        docValue: faqValue,
        docLocation: 'FAQ 回答',
        sourceLabel: 'doc',
        sourceValue: hit.line.value,
        sourceLocation: `《${hit.doc.name}》· 技术参数`,
        sourceUrl: hit.doc.productUrl,
        status: 'pending',
        checkedAt: new Date(),
      });
    }
    return result;
  }

  /**
   * 只有两侧数值明确矛盾才算冲突：一侧数值全部包含在另一侧、或无法判定的都不提醒，
   * 避免推荐类回答里其它产品的参数、多行版本写法被当成冲突。
   */
  private compareValues(faqValue: string, docValue: string): ValueRelation {
    if (valuesMatch(faqValue, docValue)) return 'same';
    const faqTokens: Set<string> = numberTokens(faqValue);
    const docTokens: Set<string> = numberTokens(docValue);
    if (faqTokens.size === 0 || docTokens.size === 0) return 'unknown';
    const faqSet: string[] = Array.from(faqTokens);
    const docSet: string[] = Array.from(docTokens);
    const docInFaq: boolean = docSet.every((token: string) =>
      faqTokens.has(token),
    );
    const faqInDoc: boolean = faqSet.every((token: string) =>
      docTokens.has(token),
    );
    if (docInFaq || faqInDoc) return 'same';
    const overlap: boolean = faqSet.some((token: string) =>
      docTokens.has(token),
    );
    return overlap ? 'unknown' : 'conflict';
  }

  /** FAQ 文本里出现资料库产品名时，取最长命中产品的那组资料 */
  private matchDocsByText(docs: DocRow[], text: string): DocRow[] {
    const normalized: string = normalizeText(text);
    if (!normalized) return [];
    const scored: { doc: DocRow; length: number }[] = docs
      .map((doc: DocRow) => {
        const names: string[] = [doc.model ?? '', doc.name]
          .map((value: string) => normalizeText(value))
          .filter((value: string) => value.length >= 6);
        const hit: string = names.find((name: string) =>
          normalized.includes(name),
        ) ?? '';
        return { doc, length: hit.length };
      })
      .filter((item: { doc: DocRow; length: number }) => item.length > 0)
      .sort((a: { length: number }, b: { length: number }) => b.length - a.length);
    const best = scored[0];
    if (!best) return [];
    return this.matchDocs(docs, best.doc.model || best.doc.name);
  }

  private parseFaqResult(raw: string): FaqCompareResult {
    const empty: FaqCompareResult = { conflicts: [], missing: [] };
    const text: string = raw.trim();
    if (!text) return empty;
    const unfenced: string = text
      .replace(/^```(?:json)?/i, '')
      .replace(/```$/i, '')
      .trim();
    const start: number = unfenced.indexOf('{');
    const end: number = unfenced.lastIndexOf('}');
    if (start < 0 || end <= start) return empty;
    try {
      const parsed: unknown = JSON.parse(unfenced.slice(start, end + 1));
      if (!parsed || typeof parsed !== 'object') return empty;
      const record = parsed as Record<string, unknown>;
      return {
        conflicts: this.readFaqConflicts(record.conflicts),
        missing: this.readFaqMissing(record.missing),
      };
    } catch {
      return empty;
    }
  }

  private readFaqMissing(value: unknown): AiFaqMissing[] {
    if (!Array.isArray(value)) return [];
    return value
      .filter(
        (item): item is Record<string, unknown> =>
          typeof item === 'object' && item !== null,
      )
      .map((item) => ({
        param: typeof item.param === 'string' ? item.param.trim() : '',
        value: typeof item.value === 'string' ? item.value.trim() : '',
      }))
      .filter((item) => item.param && item.value);
  }

  private readFaqConflicts(value: unknown): AiFaqConflict[] {
    if (!Array.isArray(value)) return [];
    return value
      .filter(
        (item): item is Record<string, unknown> =>
          typeof item === 'object' && item !== null,
      )
      .map((item) => ({
        param: typeof item.param === 'string' ? item.param.trim() : '',
        faqValue:
          typeof item.faqValue === 'string' ? item.faqValue.trim() : '',
        docValue:
          typeof item.docValue === 'string' ? item.docValue.trim() : '',
      }))
      .filter((item) => item.param && item.faqValue && item.docValue);
  }

  private async generate(
    userContent: string,
    systemPrompt: string = SYSTEM_PROMPT,
  ): Promise<string> {
    const task = (async (): Promise<string> => {
      try {
        const stream = await this.capabilityService
          .load(AI_INSTANCE_ID)
          .callStream('textGenerate', {
            system_prompt: systemPrompt,
            user_content: userContent,
          });
        return await collectStreamText(
          stream,
          (chunk: Record<string, unknown>) =>
            typeof chunk.content === 'string' ? chunk.content : '',
          MAX_AI_INPUT_CHARS,
        );
      } catch (error: unknown) {
        this.logger.warn(
          `consistency compare failed: ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
        throw new BadGatewayException('资料一致性比对服务暂时不可用，请稍后重试');
      }
    })();
    return this.withTimeout(task, AI_TIMEOUT_MS, '资料一致性比对');
  }

  private withTimeout<T>(
    task: Promise<T>,
    timeoutMs: number,
    label: string,
  ): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new BadGatewayException(`${label}超时，请稍后重试`));
      }, timeoutMs);
      task.then(
        (value: T) => {
          clearTimeout(timer);
          resolve(value);
        },
        (error: unknown) => {
          clearTimeout(timer);
          reject(error);
        },
      );
    });
  }

  private parseAiResult(raw: string): AiCompareResult | null {
    const text: string = raw.trim();
    if (!text) return null;
    const unfenced: string = text
      .replace(/^```(?:json)?/i, '')
      .replace(/```$/i, '')
      .trim();
    const start: number = unfenced.indexOf('{');
    const end: number = unfenced.lastIndexOf('}');
    if (start < 0 || end <= start) return null;
    try {
      const parsed: unknown = JSON.parse(unfenced.slice(start, end + 1));
      if (!parsed || typeof parsed !== 'object') return null;
      const record = parsed as Record<string, unknown>;
      return {
        conflicts: this.readConflicts(record.conflicts),
        missing: this.readMissing(record.missing),
      };
    } catch {
      return null;
    }
  }

  private readConflicts(value: unknown): AiConflict[] {
    if (!Array.isArray(value)) return [];
    return value
      .filter((item): item is Record<string, unknown> => typeof item === 'object' && item !== null)
      .map((item) => ({
        param: typeof item.param === 'string' ? item.param.trim() : '',
        docValue: typeof item.docValue === 'string' ? item.docValue.trim() : '',
        sourceValue:
          typeof item.sourceValue === 'string' ? item.sourceValue.trim() : '',
      }))
      .filter((item) => item.param && item.docValue && item.sourceValue);
  }

  private readMissing(value: unknown): AiMissing[] {
    if (!Array.isArray(value)) return [];
    return value
      .filter((item): item is Record<string, unknown> => typeof item === 'object' && item !== null)
      .map((item) => ({
        param: typeof item.param === 'string' ? item.param.trim() : '',
        sourceValue:
          typeof item.sourceValue === 'string' ? item.sourceValue.trim() : '',
      }))
      .filter((item) => item.param && item.sourceValue);
  }

  private findSourceRow(
    rows: SourceRow[],
    param: string,
    value: string,
  ): SourceRow | null {
    const byParam: SourceRow | undefined = rows.find(
      (row: SourceRow) =>
        valuesMatch(row.value, value) && paramsMatch(row.param, param),
    );
    return byParam ?? rows.find((row: SourceRow) => valuesMatch(row.value, value)) ?? null;
  }

  private findDocLine(
    docs: DocRow[],
    param: string,
  ): { doc: DocRow; line: SpecLine } | null {
    for (const doc of docs) {
      const line: SpecLine | undefined = parseSpecLines(doc.specs).find(
        (item: SpecLine) => paramsMatch(item.param, param),
      );
      if (line) return { doc, line };
    }
    return null;
  }

  private buildConflicts(
    conflicts: AiConflict[],
    sourceRows: SourceRow[],
    docs: DocRow[],
  ): {
    paramName: string;
    docId: string;
    docValue: string;
    docLocation: string;
    source: SourceRow;
  }[] {
    const result: {
      paramName: string;
      docId: string;
      docValue: string;
      docLocation: string;
      source: SourceRow;
    }[] = [];
    const seen: Set<string> = new Set();

    for (const item of conflicts) {
      const source: SourceRow | null = this.findSourceRow(
        sourceRows,
        item.param,
        item.sourceValue,
      );
      if (!source) continue;
      const hit = this.findDocLine(docs, item.param);
      if (!hit) continue;
      if (valuesMatch(hit.line.value, source.value)) continue;
      const key: string = `${normalizeText(hit.line.param)}|${normalizeText(source.value)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      result.push({
        paramName: hit.line.param,
        docId: hit.doc.id,
        docValue: hit.line.value,
        docLocation: `《${hit.doc.name}》· 技术参数 · ${hit.line.param}`,
        source,
      });
    }
    return result;
  }

  private buildMissing(
    missing: AiMissing[],
    sourceRows: SourceRow[],
    docs: DocRow[],
  ): { paramName: string; source: SourceRow }[] {
    const result: { paramName: string; source: SourceRow }[] = [];
    const seen: Set<string> = new Set();
    const seenValues: Set<string> = new Set();
    const target: DocRow | undefined = docs[0];

    for (const item of missing) {
      const source: SourceRow | null = this.findSourceRow(
        sourceRows,
        item.param,
        item.sourceValue,
      );
      if (!source) continue;
      if (target && hasSpecParam(target.specs, item.param)) continue;
      if (target && hasSpecValue(target.specs, source.value)) continue;
      const key: string = normalizeText(item.param);
      const valueKey: string = normalizeText(source.value);
      if (seen.has(key) || seenValues.has(valueKey)) continue;
      seen.add(key);
      seenValues.add(valueKey);
      result.push({ paramName: item.param, source });
      if (result.length >= MAX_AUTO_ROWS) break;
    }
    return result;
  }

  /** 缺失参数直接写入资料：有资料条目则追加到 specs，没有则建草稿资料 */
  private async autoFill(
    target: {
      sku: string | null;
      productName: string;
      fullName: string | null;
      productUrl: string | null;
    },
    docs: DocRow[],
    missingRows: { paramName: string; source: SourceRow }[],
    sheetRows: SourceRow[],
    matrixRows: SourceRow[],
    inMatrix: boolean,
    userId: string,
  ): Promise<{
    rows: { paramName: string; source: SourceRow }[];
    docId: string | null;
    docName: string | null;
    note: string | null;
  }> {
    const existing: DocRow | undefined = docs[0];

    if (existing) {
      let specs: string = existing.specs ?? '';
      const applied: { paramName: string; source: SourceRow }[] = [];
      for (const item of missingRows) {
        if (hasSpecValue(specs, item.source.value)) continue;
        const line: string = `${sanitizeParamName(item.paramName)}：${item.source.value}`;
        specs = specs.trim() ? `${specs.trimEnd()}\n${line}` : line;
        applied.push(item);
      }
      if (applied.length > 0) {
        await this.docService.update(existing.id, { specs }, userId);
      }
      return {
        rows: applied,
        docId: existing.id,
        docName: existing.name,
        note:
          applied.length > 0
            ? `已把 ${applied.length} 项缺失参数补充到《${existing.name}》`
            : null,
      };
    }

    const specText: string = this.buildDraftSpecs(sheetRows, matrixRows);
    if (!specText) {
      return { rows: [], docId: null, docName: null, note: null };
    }
    const name: string = target.productName.slice(0, MAX_NAME_CHARS);
    const created = await this.docService.create(
      {
        name,
        model: name,
        category: inferCategory(target.productName, inMatrix),
        summary: '依据商详页与参数对比表自动生成，待人工核对补充',
        specs: specText,
        status: 'draft',
        inProductLine: inMatrix,
        productUrl: target.productUrl ?? undefined,
      },
      userId,
    );
    return {
      rows: missingRows,
      docId: created.id,
      docName: created.name,
      note: `资料库原先没有该产品，已自动新建草稿《${created.name}》并写入 ${missingRows.length} 项参数`,
    };
  }

  private buildDraftSpecs(
    sheetRows: SourceRow[],
    matrixRows: SourceRow[],
  ): string {
    const lines: string[] = [];
    const seen: Set<string> = new Set();
    for (const row of [...sheetRows, ...matrixRows]) {
      const key: string = normalizeText(row.param);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      lines.push(`${sanitizeParamName(row.param)}：${row.value}`);
      if (lines.length >= MAX_SPEC_TEXT_ROWS) break;
    }
    return lines.join('\n');
  }
}
