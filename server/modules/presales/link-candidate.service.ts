import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  and,
  count,
  desc,
  eq,
  ilike,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import {
  DRIZZLE_DATABASE,
  type PostgresJsDatabase,
} from '@lark-apaas/fullstack-nestjs-core';

import { presalesDoc, presalesLinkCandidate } from '@server/database/schema';
import {
  PRODUCT_DOC_KIND_LABELS,
  isLinkCandidateStatus,
} from '@shared/api.interface';
import type {
  ApproveLinkCandidateRequest,
  LinkCandidate,
  LinkCandidateListQuery,
  LinkCandidateListResponse,
  LinkCandidateStatus,
  LinkCandidateSummary,
  ProductDocument,
} from '@shared/api.interface';

const DEFAULT_PAGE_SIZE = 12;
const MAX_PAGE_SIZE = 50;
const MAX_DOC_NAME_CHARS = 120;
const APPROVE_SUMMARY = '链接商详页抓取，人工审核入库';

/** 链接页抓取时已知的产品标识（ProductLinkInfo 的子集） */
export interface LinkCandidateLinkInput {
  url: string;
  productName: string | null;
  sku: string | null;
}

/** 链接页抓取结果（PageSnapshot 的子集） */
export interface LinkCandidatePageInput {
  title: string | null;
  partList: string[];
  documents: ProductDocument[];
}

/** 商详页规格行（PageSpecRow 的子集） */
export interface LinkCandidateSpecRow {
  label: string;
  value: string;
}

export interface RecordLinkCandidateInput {
  link: LinkCandidateLinkInput;
  page: LinkCandidatePageInput;
  specs: LinkCandidateSpecRow[];
  question: string;
}

export interface ApproveLinkCandidateResult {
  candidate: LinkCandidate;
  docId: string;
}

interface CandidateRow {
  id: string;
  productUrl: string;
  productName: string | null;
  sku: string | null;
  pageTitle: string | null;
  specLines: string[] | null;
  partLines: string[] | null;
  docLines: string[] | null;
  status: string;
  hitCount: number;
  lastQuestion: string | null;
  lastSeenAt: Date;
  docId: string | null;
  createdAt: Date;
  reviewedAt: Date | null;
}

const candidateColumns = {
  id: presalesLinkCandidate.id,
  productUrl: presalesLinkCandidate.productUrl,
  productName: presalesLinkCandidate.productName,
  sku: presalesLinkCandidate.sku,
  pageTitle: presalesLinkCandidate.pageTitle,
  specLines: presalesLinkCandidate.specLines,
  partLines: presalesLinkCandidate.partLines,
  docLines: presalesLinkCandidate.docLines,
  status: presalesLinkCandidate.status,
  hitCount: presalesLinkCandidate.hitCount,
  lastQuestion: presalesLinkCandidate.lastQuestion,
  lastSeenAt: presalesLinkCandidate.lastSeenAt,
  docId: presalesLinkCandidate.docId,
  createdAt: presalesLinkCandidate.createdAt,
  reviewedAt: presalesLinkCandidate.reviewedAt,
};

const toCandidate = (row: CandidateRow): LinkCandidate => ({
  id: row.id,
  productName: row.productName,
  sku: row.sku,
  productUrl: row.productUrl,
  pageTitle: row.pageTitle,
  specLines: row.specLines ?? [],
  partLines: row.partLines ?? [],
  docLines: row.docLines ?? [],
  status: isLinkCandidateStatus(row.status) ? row.status : 'pending',
  hitCount: row.hitCount,
  lastQuestion: row.lastQuestion,
  lastSeenAt: row.lastSeenAt.toISOString(),
  docId: row.docId,
  createdAt: row.createdAt.toISOString(),
  reviewedAt: row.reviewedAt ? row.reviewedAt.toISOString() : null,
});

/** 规格写成「参数名：值」（不带列表前缀，后续可直接写进资料库 specs） */
const toSpecLines = (specs: LinkCandidateSpecRow[]): string[] => {
  const seen: Set<string> = new Set();
  const lines: string[] = [];
  for (const spec of specs) {
    const label: string = spec.label.trim();
    const value: string = spec.value.trim();
    if (!label || !value) continue;
    const line: string = `${label}：${value}`;
    if (seen.has(line)) continue;
    seen.add(line);
    lines.push(line);
  }
  return lines;
};

/** 文档写成「类型：标题 - 链接」，与【可用文档】渲染格式一致 */
const toDocLines = (documents: ProductDocument[]): string[] =>
  documents.map(
    (doc: ProductDocument) =>
      `${PRODUCT_DOC_KIND_LABELS[doc.kind]}：${doc.title} - ${doc.url}`,
  );

@Injectable()
export class LinkCandidateService {
  constructor(
    @Inject(DRIZZLE_DATABASE)
    private readonly db: PostgresJsDatabase,
  ) {}

  /** 链接页产品未收录进资料库时登记待审核候选；已存在则累加命中次数 */
  async record(input: RecordLinkCandidateInput): Promise<void> {
    const productUrl: string = input.link.url?.trim() ?? '';
    if (!productUrl) return;

    const snapshot = {
      productName: input.link.productName,
      sku: input.link.sku,
      pageTitle: input.page.title,
      specLines: toSpecLines(input.specs),
      partLines: input.page.partList.slice(),
      docLines: toDocLines(input.page.documents),
    };

    const existing: { id: string; status: string }[] = await this.db
      .select({
        id: presalesLinkCandidate.id,
        status: presalesLinkCandidate.status,
      })
      .from(presalesLinkCandidate)
      .where(eq(presalesLinkCandidate.productUrl, productUrl))
      .limit(1);

    const row = existing[0];
    if (!row) {
      await this.db.insert(presalesLinkCandidate).values({
        productUrl,
        productName: snapshot.productName,
        sku: snapshot.sku,
        pageTitle: snapshot.pageTitle,
        specLines: snapshot.specLines,
        partLines: snapshot.partLines,
        docLines: snapshot.docLines,
        status: 'pending',
        hitCount: 1,
        lastQuestion: input.question,
        lastSeenAt: sql`CURRENT_TIMESTAMP`,
        updatedAt: sql`CURRENT_TIMESTAMP`,
      });
      return;
    }

    // 待审核的候选刷新页面快照；已审核过的保留人工审核时的内容，只累加命中次数
    if (row.status === 'pending') {
      await this.db
        .update(presalesLinkCandidate)
        .set({
          productName: snapshot.productName,
          sku: snapshot.sku,
          pageTitle: snapshot.pageTitle,
          specLines: snapshot.specLines,
          partLines: snapshot.partLines,
          docLines: snapshot.docLines,
          hitCount: sql`${presalesLinkCandidate.hitCount} + 1`,
          lastQuestion: input.question,
          lastSeenAt: sql`CURRENT_TIMESTAMP`,
          updatedAt: sql`CURRENT_TIMESTAMP`,
        })
        .where(eq(presalesLinkCandidate.id, row.id));
      return;
    }

    await this.db
      .update(presalesLinkCandidate)
      .set({
        hitCount: sql`${presalesLinkCandidate.hitCount} + 1`,
        lastQuestion: input.question,
        lastSeenAt: sql`CURRENT_TIMESTAMP`,
        updatedAt: sql`CURRENT_TIMESTAMP`,
      })
      .where(eq(presalesLinkCandidate.id, row.id));
  }

  async list(query: LinkCandidateListQuery): Promise<LinkCandidateListResponse> {
    const page: number = query.page !== undefined && query.page > 0 ? query.page : 1;
    const requested: number =
      query.pageSize !== undefined && query.pageSize > 0
        ? query.pageSize
        : DEFAULT_PAGE_SIZE;
    const pageSize: number = Math.min(requested, MAX_PAGE_SIZE);

    const conditions: SQL[] = [];
    if (query.status) {
      conditions.push(eq(presalesLinkCandidate.status, query.status));
    }
    const keyword: string = query.keyword?.trim() ?? '';
    if (keyword) {
      const pattern = `%${keyword}%`;
      const keywordCondition = or(
        ilike(presalesLinkCandidate.productName, pattern),
        ilike(presalesLinkCandidate.sku, pattern),
        ilike(presalesLinkCandidate.lastQuestion, pattern),
        ilike(presalesLinkCandidate.productUrl, pattern),
      );
      if (keywordCondition) conditions.push(keywordCondition);
    }
    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    const rows: CandidateRow[] = await this.db
      .select(candidateColumns)
      .from(presalesLinkCandidate)
      .where(whereClause)
      .orderBy(desc(presalesLinkCandidate.lastSeenAt))
      .limit(pageSize)
      .offset((page - 1) * pageSize);

    const [totalRow] = await this.db
      .select({ value: count() })
      .from(presalesLinkCandidate)
      .where(whereClause);

    return {
      items: rows.map(toCandidate),
      total: totalRow?.value ?? 0,
      page,
      pageSize,
    };
  }

  async summary(): Promise<LinkCandidateSummary> {
    const rows: { status: string; value: number }[] = await this.db
      .select({
        status: presalesLinkCandidate.status,
        value: count(),
      })
      .from(presalesLinkCandidate)
      .groupBy(presalesLinkCandidate.status);

    const countOf = (status: LinkCandidateStatus): number =>
      rows.find((row: { status: string; value: number }) => row.status === status)
        ?.value ?? 0;

    return {
      pending: countOf('pending'),
      approved: countOf('approved'),
      rejected: countOf('rejected'),
    };
  }

  /** 审核通过：按候选里抓到的页面原文建一条已发布资料，并把候选标记为已入库 */
  async approve(
    id: string,
    dto: ApproveLinkCandidateRequest,
    userId: string,
  ): Promise<ApproveLinkCandidateResult> {
    const candidate: LinkCandidate = await this.getById(id);
    if (candidate.status === 'approved') {
      throw new BadRequestException('该资料已入库');
    }

    const request: ApproveLinkCandidateRequest = dto ?? {};
    const rawName: string =
      request.name?.trim() ||
      candidate.productName?.trim() ||
      candidate.pageTitle?.trim() ||
      '';
    if (!rawName) {
      throw new BadRequestException('缺少产品名称，请补充名称后再入库');
    }

    const docName: string =
      rawName.length > MAX_DOC_NAME_CHARS
        ? rawName.slice(0, MAX_DOC_NAME_CHARS)
        : rawName;
    const [created]: { id: string }[] = await this.db
      .insert(presalesDoc)
      .values({
        name: docName,
        model: request.model?.trim() || candidate.sku || null,
        category: request.category ?? 'other',
        summary: APPROVE_SUMMARY,
        highlights: [],
        specs: candidate.specLines.join('\n'),
        scenarios: null,
        faq: null,
        tags: [],
        status: 'published',
        inProductLine: request.inProductLine ?? true,
        productUrl: candidate.productUrl,
        createdBy: userId,
        updatedBy: userId,
      })
      .returning({ id: presalesDoc.id });
    const docId: string = created.id;

    await this.db
      .update(presalesLinkCandidate)
      .set({
        status: 'approved',
        docId,
        reviewedAt: sql`CURRENT_TIMESTAMP`,
        reviewedBy: userId,
        updatedAt: sql`CURRENT_TIMESTAMP`,
      })
      .where(eq(presalesLinkCandidate.id, id));

    const updated: LinkCandidate = await this.getById(id);
    return { candidate: updated, docId };
  }

  /** 驳回候选：只改状态，不写资料库 */
  async reject(id: string, userId: string): Promise<LinkCandidate> {
    const candidate: LinkCandidate = await this.getById(id);
    if (candidate.status === 'approved') {
      throw new BadRequestException('该资料已入库，无法驳回');
    }

    await this.db
      .update(presalesLinkCandidate)
      .set({
        status: 'rejected',
        reviewedAt: sql`CURRENT_TIMESTAMP`,
        reviewedBy: userId,
        updatedAt: sql`CURRENT_TIMESTAMP`,
      })
      .where(eq(presalesLinkCandidate.id, id));

    return this.getById(id);
  }

  private async getById(id: string): Promise<LinkCandidate> {
    const rows: CandidateRow[] = await this.db
      .select(candidateColumns)
      .from(presalesLinkCandidate)
      .where(eq(presalesLinkCandidate.id, id))
      .limit(1);
    const row = rows[0];
    if (!row) throw new NotFoundException('候选资料不存在或已被删除');
    return toCandidate(row);
  }
}
