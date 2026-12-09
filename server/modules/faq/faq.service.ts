import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { DRIZZLE_DATABASE, type PostgresJsDatabase } from '@lark-apaas/fullstack-nestjs-core';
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

import type {
  CreateFaqRequest,
  FaqItem,
  FaqListResult,
  FaqReviewAction,
  FaqSourceResult,
  QaHistoryItem,
  UpdateFaqRequest,
} from '@shared/api.interface';
import { isFaqStatus } from '@shared/api.interface';
import { faqItems, presalesConsistencyIssue, qaHistory } from '@server/database/schema';
import { toQaHistoryItem, type QaHistoryRow } from '../scoring/qa-history.mapper';
import { PresalesConsistencyService } from '../presales/presales-consistency.service';

const MAX_PAGE_SIZE = 100;
const SOURCE_HISTORY_LIMIT = 20;

type FaqRow = typeof faqItems.$inferSelect;

function toFaqItem(row: FaqRow, conflictCount = 0): FaqItem {
  return {
    id: row.id,
    question: row.question,
    keywords: row.keywords,
    answer: row.answer,
    sourceSessionId: row.sourceSessionId ?? null,
    status: isFaqStatus(row.status) ? row.status : 'pending',
    reviewNote: row.reviewNote ?? null,
    reviewedAt: row.reviewedAt ? row.reviewedAt.toISOString() : null,
    reviewedBy: row.reviewedBy ?? null,
    createdBy: row.createdBy ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    conflictCount,
  };
}

@Injectable()
export class FaqService {
  private readonly logger = new Logger(FaqService.name);

  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
    private readonly consistencyService: PresalesConsistencyService,
  ) {}

  /** 收录/修改后异步核对与资料库的冲突与缺失，不阻塞保存 */
  private triggerConflictCheck(faqId: string, userId: string): void {
    void this.consistencyService
      .checkFaq(faqId, userId)
      .catch((error: unknown) => {
      this.logger.warn(
        `FAQ 冲突检测失败: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    });
  }

  /** 待确认冲突数，按 FAQ id 统计 */
  private async issueCounts(faqIds: string[]): Promise<Map<string, number>> {
    const result: Map<string, number> = new Map();
    if (faqIds.length === 0) return result;
    const rows: { faqId: string | null; total: number }[] = await this.db
      .select({
        faqId: presalesConsistencyIssue.faqId,
        total: sql<number>`count(*)::int`,
      })
      .from(presalesConsistencyIssue)
      .where(
        and(
          inArray(presalesConsistencyIssue.faqId, faqIds),
          eq(presalesConsistencyIssue.origin, 'faq'),
          eq(presalesConsistencyIssue.status, 'pending'),
        ),
      )
      .groupBy(presalesConsistencyIssue.faqId);
    rows.forEach((row: { faqId: string | null; total: number }) => {
      if (row.faqId) result.set(row.faqId, Number(row.total));
    });
    return result;
  }

  /** 同一标准问题重复收录时更新原条目并退回待审核，避免 FAQ 库出现重复问题 */
  async create(userId: string, input: CreateFaqRequest): Promise<FaqItem> {
    const question: string = input.question.trim();
    const existingRows: FaqRow[] = await this.db
      .select()
      .from(faqItems)
      .where(eq(faqItems.question, question))
      .limit(1);
    const existing: FaqRow | undefined = existingRows[0];

    if (existing) {
      const updatedRows: FaqRow[] = await this.db
        .update(faqItems)
        .set({
          keywords: input.keywords.trim(),
          answer: input.answer.trim(),
          sourceSessionId: input.sourceSessionId?.trim() || existing.sourceSessionId,
          status: 'pending',
          reviewNote: null,
          reviewedAt: null,
          reviewedBy: null,
          updatedAt: new Date(),
          updatedBy: userId,
        })
        .where(eq(faqItems.id, existing.id))
        .returning();

      const updated = updatedRows[0];
      if (!updated) throw new NotFoundException('FAQ 不存在');
      this.triggerConflictCheck(updated.id, userId);
      return toFaqItem(updated);
    }

    const rows: FaqRow[] = await this.db
      .insert(faqItems)
      .values({
        question,
        keywords: input.keywords.trim(),
        answer: input.answer.trim(),
        sourceSessionId: input.sourceSessionId?.trim() || null,
        status: 'pending',
        createdBy: userId,
        updatedBy: userId,
      })
      .returning();

    const row = rows[0];
    if (!row) throw new Error('创建 FAQ 失败');
    this.triggerConflictCheck(row.id, userId);
    return toFaqItem(row);
  }

  async list(params: {
    page: number;
    pageSize: number;
    status?: 'pending' | 'approved' | 'rejected';
    keyword?: string;
  }): Promise<FaqListResult> {
    const page = Math.max(params.page, 1);
    const pageSize = Math.min(Math.max(params.pageSize, 1), MAX_PAGE_SIZE);

    const conditions: SQL[] = [];
    if (params.status) conditions.push(eq(faqItems.status, params.status));

    const keyword = params.keyword?.trim();
    if (keyword) {
      const pattern = `%${keyword}%`;
      const condition = or(
        ilike(faqItems.question, pattern),
        ilike(faqItems.keywords, pattern),
        ilike(faqItems.answer, pattern),
      );
      if (condition) conditions.push(condition);
    }

    const where = conditions.length > 0 ? and(...conditions) : undefined;

    const rows: FaqRow[] = await this.db
      .select()
      .from(faqItems)
      .where(where)
      .orderBy(desc(faqItems.createdAt))
      .limit(pageSize)
      .offset((page - 1) * pageSize);

    const totalRows = await this.db
      .select({ total: count() })
      .from(faqItems)
      .where(where);

    const conflictCounts: Map<string, number> = await this.issueCounts(
      rows.map((row: FaqRow) => row.id),
    );

    return {
      items: rows.map((row: FaqRow) =>
        toFaqItem(row, conflictCounts.get(row.id) ?? 0),
      ),
      total: Number(totalRows[0]?.total ?? 0),
      page,
      pageSize,
    };
  }

  async detail(id: string): Promise<FaqItem> {
    const row = await this.findById(id);
    if (!row) throw new NotFoundException('FAQ 不存在');
    const counts: Map<string, number> = await this.issueCounts([row.id]);
    return toFaqItem(row, counts.get(row.id) ?? 0);
  }

  /** 已通过或已驳回的 FAQ 被编辑后退回待审核，保证回收答案必须重新过审 */
  async update(id: string, userId: string, input: UpdateFaqRequest): Promise<FaqItem> {
    const existing = await this.findById(id);
    if (!existing) throw new NotFoundException('FAQ 不存在');

    const patch: Partial<typeof faqItems.$inferInsert> = {};
    if (input.question !== undefined) patch.question = input.question.trim();
    if (input.keywords !== undefined) patch.keywords = input.keywords.trim();
    if (input.answer !== undefined) patch.answer = input.answer.trim();

    if (Object.keys(patch).length === 0) {
      throw new BadRequestException('未提供可更新字段');
    }

    if (existing.status === 'approved' || existing.status === 'rejected') {
      patch.status = 'pending';
      patch.reviewNote = null;
      patch.reviewedAt = null;
      patch.reviewedBy = null;
    }

    patch.updatedAt = new Date();
    patch.updatedBy = userId;

    const rows: FaqRow[] = await this.db
      .update(faqItems)
      .set(patch)
      .where(eq(faqItems.id, id))
      .returning();

    const row = rows[0];
    if (!row) throw new NotFoundException('FAQ 不存在');
    this.triggerConflictCheck(row.id, userId);
    return toFaqItem(row);
  }

  async review(
    id: string,
    userId: string,
    input: { action: FaqReviewAction; note?: string },
  ): Promise<FaqItem> {
    const existing = await this.findById(id);
    if (!existing) throw new NotFoundException('FAQ 不存在');

    const note = input.note?.trim() ?? '';
    if (input.action === 'reject' && !note) {
      throw new BadRequestException('驳回时必须填写审核意见');
    }

    const now = new Date();
    const rows: FaqRow[] = await this.db
      .update(faqItems)
      .set({
        status: input.action === 'approve' ? 'approved' : 'rejected',
        reviewNote: note || null,
        reviewedAt: now,
        reviewedBy: userId,
        updatedAt: now,
        updatedBy: userId,
      })
      .where(eq(faqItems.id, id))
      .returning();

    const row = rows[0];
    if (!row) throw new NotFoundException('FAQ 不存在');
    return toFaqItem(row);
  }

  async remove(id: string): Promise<void> {
    const deleted = await this.db
      .delete(faqItems)
      .where(eq(faqItems.id, id))
      .returning({ id: faqItems.id });

    if (deleted.length === 0) throw new NotFoundException('FAQ 不存在');
  }

  async source(id: string): Promise<FaqSourceResult> {
    const faq = await this.findById(id);
    if (!faq) throw new NotFoundException('FAQ 不存在');

    const sessionId = faq.sourceSessionId?.trim();
    if (!sessionId) throw new NotFoundException('该 FAQ 没有关联的来源会话');

    const rows: QaHistoryRow[] = await this.db
      .select()
      .from(qaHistory)
      .where(eq(qaHistory.sessionId, sessionId))
      .orderBy(desc(qaHistory.createdAt))
      .limit(SOURCE_HISTORY_LIMIT);

    const items: QaHistoryItem[] = rows.map((row: QaHistoryRow) => toQaHistoryItem(row));
    return { sessionId, items };
  }

  private async findById(id: string): Promise<FaqRow | null> {
    const rows: FaqRow[] = await this.db
      .select()
      .from(faqItems)
      .where(eq(faqItems.id, id))
      .limit(1);
    return rows[0] ?? null;
  }
}
