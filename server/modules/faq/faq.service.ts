import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DRIZZLE_DATABASE, type PostgresJsDatabase } from '@lark-apaas/fullstack-nestjs-core';
import { and, count, desc, eq, ilike, or, type SQL } from 'drizzle-orm';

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
import { faqItems, qaHistory } from '@server/database/schema';
import { toQaHistoryItem, type QaHistoryRow } from '../scoring/qa-history.mapper';

const MAX_PAGE_SIZE = 100;
const SOURCE_HISTORY_LIMIT = 20;

type FaqRow = typeof faqItems.$inferSelect;

function toFaqItem(row: FaqRow): FaqItem {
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
  };
}

@Injectable()
export class FaqService {
  constructor(@Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase) {}

  async create(userId: string, input: CreateFaqRequest): Promise<FaqItem> {
    const rows: FaqRow[] = await this.db
      .insert(faqItems)
      .values({
        question: input.question.trim(),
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

    return {
      items: rows.map((row: FaqRow) => toFaqItem(row)),
      total: Number(totalRows[0]?.total ?? 0),
      page,
      pageSize,
    };
  }

  async detail(id: string): Promise<FaqItem> {
    const row = await this.findById(id);
    if (!row) throw new NotFoundException('FAQ 不存在');
    return toFaqItem(row);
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
