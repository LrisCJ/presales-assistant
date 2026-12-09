import { BadRequestException, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { DRIZZLE_DATABASE, type PostgresJsDatabase } from '@lark-apaas/fullstack-nestjs-core';
import { and, count, desc, eq, sql } from 'drizzle-orm';

import {
  EVIDENCE_KINDS,
  isConfidenceLevel,
  isVerificationQuestionType,
  type ApproveFaqDraftResult,
  type EvidenceItem,
  type FaqDraft,
  type FaqDraftListResult,
  type UpdateFaqDraftRequest,
  type VerificationInfo,
} from '@shared/api.interface';
import { faqDrafts, faqItems } from '@server/database/schema';
import { PresalesConsistencyService } from '../presales/presales-consistency.service';

const MAX_PAGE_SIZE = 100;
const PENDING_STATUS = 'pending';

export interface CreateDraftParams {
  question: string;
  answer: string;
  verification: VerificationInfo;
  historyId: string;
  sessionId: string;
  userId: string;
}

type DraftRow = typeof faqDrafts.$inferSelect;

function toEvidence(value: unknown): EvidenceItem[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item: unknown): item is EvidenceItem => {
      if (!item || typeof item !== 'object') return false;
      const { kind, label } = item as { kind?: unknown; label?: unknown };
      return (
        typeof kind === 'string' &&
        typeof label === 'string' &&
        (EVIDENCE_KINDS as readonly string[]).includes(kind)
      );
    })
    .map((item: EvidenceItem) => ({ kind: item.kind, label: item.label, ref: item.ref ?? null }));
}

function toFaqDraft(row: DraftRow): FaqDraft {
  return {
    id: row.id,
    question: row.question,
    answer: row.answer,
    confidence: isConfidenceLevel(row.confidence) ? row.confidence : 'medium',
    questionType: isVerificationQuestionType(row.questionType) ? row.questionType : 'theory',
    evidence: toEvidence(row.evidence),
    status: 'pending',
    sourceSessionId: row.sourceSessionId ?? null,
    sourceHistoryId: row.sourceHistoryId ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

@Injectable()
export class FaqDraftService {
  private readonly logger = new Logger(FaqDraftService.name);

  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
    private readonly consistencyService: PresalesConsistencyService,
  ) {}

  /**
   * 高置信度且无护栏的回答才沉淀为草稿；草稿只是待审核记录，
   * 不改动 faq_items，命中链路不会读取草稿。
   */
  async maybeCreateDraft(params: CreateDraftParams): Promise<void> {
    const { verification } = params;
    if (verification.confidence !== 'high') return;
    if (verification.guardrail !== 'none') return;
    if (verification.evidence.length === 0) return;

    const question = params.question.trim();
    const answer = params.answer.trim();
    if (!question || !answer) return;

    try {
      const existingFaq = await this.db
        .select({ id: faqItems.id })
        .from(faqItems)
        .where(eq(faqItems.question, question))
        .limit(1);
      if (existingFaq.length > 0) return;

      const existingDraft = await this.db
        .select({ id: faqDrafts.id })
        .from(faqDrafts)
        .where(and(eq(faqDrafts.question, question), eq(faqDrafts.status, PENDING_STATUS)))
        .limit(1);
      if (existingDraft.length > 0) return;

      await this.db.insert(faqDrafts).values({
        question,
        answer,
        confidence: verification.confidence,
        questionType: verification.questionType,
        evidence: verification.evidence,
        status: PENDING_STATUS,
        sourceHistoryId: params.historyId,
        sourceSessionId: params.sessionId,
        userId: params.userId,
        createdBy: params.userId,
        updatedBy: params.userId,
      });
    } catch (error) {
      this.logger.warn(
        `faq draft 写入失败: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  /**
   * 用户纠正回答 → 待审 FAQ 草稿。
   * 同问题已有已通过的 FAQ 或待审草稿时不重复建，统一返回 null。
   */
  async createFromCorrection(params: {
    question: string;
    correction: string;
    historyId: string;
    sessionId: string;
    userId: string;
  }): Promise<string | null> {
    const question = params.question.trim();
    const answer = params.correction.trim();
    if (!question || !answer) return null;

    try {
      const sameQuestion = sql`lower(btrim(${question}))`;

      const existingFaq = await this.db
        .select({ id: faqItems.id })
        .from(faqItems)
        .where(
          and(
            eq(faqItems.status, 'approved'),
            sql`lower(btrim(${faqItems.question})) = ${sameQuestion}`,
          ),
        )
        .limit(1);
      if (existingFaq.length > 0) return null;

      const evidence: EvidenceItem[] = [{ kind: 'kb', label: '用户纠正', ref: null }];

      const existingDraft = await this.db
        .select({ id: faqDrafts.id })
        .from(faqDrafts)
        .where(
          and(
            eq(faqDrafts.status, PENDING_STATUS),
            sql`lower(btrim(${faqDrafts.question})) = ${sameQuestion}`,
          ),
        )
        .limit(1);
      if (existingDraft.length > 0) {
        const updated = await this.db
          .update(faqDrafts)
          .set({
            answer,
            confidence: 'low',
            evidence,
            sourceHistoryId: params.historyId,
            sourceSessionId: params.sessionId,
            updatedBy: params.userId,
            updatedAt: new Date(),
          })
          .where(eq(faqDrafts.id, existingDraft[0].id))
          .returning({ id: faqDrafts.id });
        return updated[0]?.id ?? null;
      }
      const inserted = await this.db
        .insert(faqDrafts)
        .values({
          question: params.question.trim(),
          answer,
          confidence: 'low',
          questionType: 'theory',
          evidence,
          status: PENDING_STATUS,
          sourceHistoryId: params.historyId,
          sourceSessionId: params.sessionId,
          userId: params.userId,
          createdBy: params.userId,
          updatedBy: params.userId,
        })
        .returning({ id: faqDrafts.id });

      return inserted[0]?.id ?? null;
    } catch (error) {
      this.logger.error(
        `用户纠正生成 FAQ 草稿失败: ${error instanceof Error ? error.message : String(error)}`,
        error instanceof Error ? error.stack : undefined,
      );
      return null;
    }
  }

  async list(params: { page: number; pageSize: number }): Promise<FaqDraftListResult> {
    const page = Math.max(params.page, 1);
    const pageSize = Math.min(Math.max(params.pageSize, 1), MAX_PAGE_SIZE);
    const where = eq(faqDrafts.status, PENDING_STATUS);

    const rows: DraftRow[] = await this.db
      .select()
      .from(faqDrafts)
      .where(where)
      .orderBy(desc(faqDrafts.createdAt))
      .limit(pageSize)
      .offset((page - 1) * pageSize);

    const totalRows = await this.db.select({ total: count() }).from(faqDrafts).where(where);

    return {
      items: rows.map((row: DraftRow) => toFaqDraft(row)),
      total: Number(totalRows[0]?.total ?? 0),
      page,
      pageSize,
    };
  }

  /** 人工修订草稿内容：仍留在待审核，通过后才写入 FAQ 库 */
  async update(
    id: string,
    userId: string,
    input: UpdateFaqDraftRequest,
  ): Promise<FaqDraft> {
    const patch: Partial<typeof faqDrafts.$inferInsert> = {};
    if (input.question !== undefined) {
      const question = input.question.trim();
      if (!question) throw new BadRequestException('标准问题不能为空');
      patch.question = question;
    }
    if (input.answer !== undefined) {
      const answer = input.answer.trim();
      if (!answer) throw new BadRequestException('标准答案不能为空');
      patch.answer = answer;
    }
    if (Object.keys(patch).length === 0) {
      throw new BadRequestException('未提供可更新字段');
    }
    patch.updatedAt = new Date();
    patch.updatedBy = userId;

    const updated: DraftRow[] = await this.db
      .update(faqDrafts)
      .set(patch)
      .where(and(eq(faqDrafts.id, id), eq(faqDrafts.status, PENDING_STATUS)))
      .returning();
    const row = updated[0];
    if (!row) throw new NotFoundException('FAQ 草稿不存在');
    return toFaqDraft(row);
  }

  /** 审核通过：草稿转为正式 FAQ（approved）并从草稿表移除，原子执行 */
  async approve(id: string, userId: string): Promise<ApproveFaqDraftResult> {
    const result: ApproveFaqDraftResult = await this.db.transaction(async (tx) => {
      const drafts: DraftRow[] = await tx
        .select()
        .from(faqDrafts)
        .where(eq(faqDrafts.id, id))
        .limit(1);
      const draft = drafts[0];
      if (!draft) throw new NotFoundException('FAQ 草稿不存在');

      const now = new Date();
      const inserted = await tx
        .insert(faqItems)
        .values({
          question: draft.question,
          keywords: draft.question,
          answer: draft.answer,
          sourceSessionId: draft.sourceSessionId ?? null,
          status: 'approved',
          reviewedAt: now,
          reviewedBy: userId,
          createdBy: draft.userId ?? userId,
          updatedBy: userId,
        })
        .returning({ id: faqItems.id });

      const faqId = inserted[0]?.id;
      if (!faqId) throw new Error('写入 FAQ 失败');

      const removed = await tx
        .delete(faqDrafts)
        .where(eq(faqDrafts.id, id))
        .returning({ id: faqDrafts.id });
      if (removed.length === 0) throw new NotFoundException('FAQ 草稿不存在');

      return { faqId };
    });
    void this.consistencyService.checkFaq(result.faqId).catch((error: unknown) => {
      this.logger.warn(
        `FAQ 冲突检测失败: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    });
    return result;
  }

  async discard(id: string): Promise<void> {
    const removed = await this.db
      .delete(faqDrafts)
      .where(eq(faqDrafts.id, id))
      .returning({ id: faqDrafts.id });
    if (removed.length === 0) throw new NotFoundException('FAQ 草稿不存在');
  }
}
