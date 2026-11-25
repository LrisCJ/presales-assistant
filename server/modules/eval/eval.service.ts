import { randomUUID } from 'crypto';
import { Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import {
  DRIZZLE_DATABASE,
  type PostgresJsDatabase,
} from '@lark-apaas/fullstack-nestjs-core';
import { and, asc, count, desc, eq, min, sql, type SQL } from 'drizzle-orm';

import type {
  ChatResponse,
  CreateGoldenQaCaseRequest,
  GoldenQaCase,
  GoldenQaCaseListResult,
  GoldenQaRunHistoryItem,
  GoldenQaRunHistoryListResult,
  GoldenQaRunItem,
  GoldenQaRunResult,
  SourceReference,
  UpdateGoldenQaCaseRequest,
} from '@shared/api.interface';
import { isGoldenQaCategory } from '@shared/api.interface';
import { goldenQa, goldenQaRun } from '@server/database/schema';
import { ChatService } from '../chat/chat.service';

/** 一轮最多执行的用例数 */
const MAX_RUN_CASES = 20;
/** 回答摘录长度 */
const ANSWER_EXCERPT_CHARS = 300;

type GoldenQaCaseRow = typeof goldenQa.$inferSelect;
type GoldenQaRunInsert = typeof goldenQaRun.$inferInsert;

interface CaseAssertion {
  passed: boolean;
  detail: string;
  matchedTitles: string[];
}

/** 大小写、空白不敏感的归一化，用于来源标题关键字匹配 */
function normalizeForMatch(value: string): string {
  return value.toLowerCase().replace(/\s+/gu, '');
}

function toGoldenQaCase(row: GoldenQaCaseRow): GoldenQaCase {
  return {
    id: row.id,
    question: row.question,
    category: isGoldenQaCategory(row.category) ? row.category : 'theory',
    expectedMaterialKeyword: row.expectedMaterialKeyword ?? null,
    expectedKeywords: row.expectedKeywords ?? [],
    acceptance: row.acceptance,
    enabled: row.enabled,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toErrorDetail(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

@Injectable()
export class EvalService {
  private readonly logger = new Logger(EvalService.name);

  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
    private readonly chatService: ChatService,
  ) {}

  async listCases(query: {
    page: number;
    pageSize: number;
    enabled?: boolean;
  }): Promise<GoldenQaCaseListResult> {
    const page = query.page;
    const pageSize = query.pageSize;
    const conditions: SQL[] = [];
    if (typeof query.enabled === 'boolean') {
      conditions.push(eq(goldenQa.enabled, query.enabled));
    }
    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    const totalRows: { total: number }[] = await this.db
      .select({ total: count() })
      .from(goldenQa)
      .where(whereClause);
    const total = totalRows[0]?.total ?? 0;

    const rows: GoldenQaCaseRow[] = await this.db
      .select()
      .from(goldenQa)
      .where(whereClause)
      .orderBy(asc(goldenQa.createdAt))
      .limit(pageSize)
      .offset((page - 1) * pageSize);

    return {
      items: rows.map((row: GoldenQaCaseRow) => toGoldenQaCase(row)),
      total,
      page,
      pageSize,
    };
  }

  async createCase(body: CreateGoldenQaCaseRequest): Promise<GoldenQaCase> {
    const rows: GoldenQaCaseRow[] = await this.db
      .insert(goldenQa)
      .values({
        question: body.question.trim(),
        category: body.category,
        expectedMaterialKeyword: body.expectedMaterialKeyword?.trim() || null,
        expectedKeywords: body.expectedKeywords ?? [],
        acceptance: body.acceptance?.trim() ?? '',
        enabled: body.enabled ?? true,
      })
      .returning();

    const created = rows[0];
    if (!created) {
      throw new NotFoundException('用例创建失败');
    }
    return toGoldenQaCase(created);
  }

  async updateCase(
    id: string,
    body: UpdateGoldenQaCaseRequest,
  ): Promise<GoldenQaCase> {
    const patch: Partial<typeof goldenQa.$inferInsert> = {};

    if (body.question !== undefined) {
      patch.question = body.question.trim();
    }
    if (body.category !== undefined) {
      patch.category = body.category;
    }
    if (body.expectedMaterialKeyword !== undefined) {
      patch.expectedMaterialKeyword = body.expectedMaterialKeyword.trim() || null;
    }
    if (body.expectedKeywords !== undefined) {
      patch.expectedKeywords = body.expectedKeywords;
    }
    if (body.acceptance !== undefined) {
      patch.acceptance = body.acceptance.trim();
    }
    if (body.enabled !== undefined) {
      patch.enabled = body.enabled;
    }

    if (Object.keys(patch).length === 0) {
      const existing = await this.findCase(id);
      return toGoldenQaCase(existing);
    }

    patch.updatedAt = new Date();

    const rows: GoldenQaCaseRow[] = await this.db
      .update(goldenQa)
      .set(patch)
      .where(eq(goldenQa.id, id))
      .returning();

    const updated = rows[0];
    if (!updated) {
      throw new NotFoundException('用例不存在');
    }
    return toGoldenQaCase(updated);
  }

  async deleteCase(id: string): Promise<void> {
    const deleted = await this.db
      .delete(goldenQa)
      .where(eq(goldenQa.id, id))
      .returning({ id: goldenQa.id });

    if (deleted.length === 0) {
      throw new NotFoundException('用例不存在');
    }
  }

  async runAll(userId: string): Promise<GoldenQaRunResult> {
    const runId = randomUUID();
    const rows: GoldenQaCaseRow[] = await this.db
      .select()
      .from(goldenQa)
      .where(eq(goldenQa.enabled, true))
      .orderBy(asc(goldenQa.createdAt))
      .limit(MAX_RUN_CASES + 1);

    const truncated = rows.length > MAX_RUN_CASES;
    const cases = rows.slice(0, MAX_RUN_CASES);

    if (cases.length === 0) {
      this.logger.warn(`golden qa run ${runId} skipped: no enabled case`);
      return { runId, total: 0, passed: 0, failed: 0, items: [] };
    }

    const sessionId = `eval-${runId}`;
    const items: GoldenQaRunItem[] = [];
    const insertRows: GoldenQaRunInsert[] = [];

    for (const item of cases) {
      const startedAt = Date.now();
      let passed = false;
      let detail = '';
      let answerExcerpt = '';
      let matchedTitles: string[] = [];
      let confidence: string | null = null;

      try {
        const response: ChatResponse = await this.chatService.answer(
          item.question,
          userId,
          sessionId,
          'web',
        );
        const assertion = this.evaluate(item, response);
        passed = assertion.passed;
        detail = assertion.detail;
        matchedTitles = assertion.matchedTitles;
        answerExcerpt = response.answer.slice(0, ANSWER_EXCERPT_CHARS);
        confidence = response.verification.confidence;
      } catch (error) {
        passed = false;
        detail = `执行失败: ${toErrorDetail(error)}`;
        this.logger.error(
          `golden qa case failed: id=${item.id}`,
          error instanceof Error ? error.stack : String(error),
        );
      }

      const durationMs = Date.now() - startedAt;
      items.push({
        caseId: item.id,
        question: item.question,
        passed,
        detail,
        answerExcerpt,
        matchedTitles,
        confidence,
        durationMs,
      });
      insertRows.push({
        caseId: item.id,
        runId,
        passed,
        detail,
        answerExcerpt,
        matchedTitles,
        confidence,
        durationMs,
      });
    }

    if (truncated) {
      const note = `本轮仅执行前 ${MAX_RUN_CASES} 条启用用例，其余用例已截断`;
      this.logger.warn(`golden qa run ${runId} truncated at ${MAX_RUN_CASES}`);
      const first = items[0];
      if (first) {
        first.detail = `${note}；${first.detail}`;
        const firstRow = insertRows[0];
        if (firstRow) {
          firstRow.detail = first.detail;
        }
      }
    }

    await this.db.insert(goldenQaRun).values(insertRows);

    const passedCount = items.filter((item: GoldenQaRunItem) => item.passed).length;
    return {
      runId,
      total: items.length,
      passed: passedCount,
      failed: items.length - passedCount,
      items,
    };
  }

  async listRuns(query: {
    page: number;
    pageSize: number;
  }): Promise<GoldenQaRunHistoryListResult> {
    const page = query.page;
    const pageSize = query.pageSize;

    const totalRows: { total: number | string }[] = await this.db
      .select({ total: sql<number>`count(distinct ${goldenQaRun.runId})` })
      .from(goldenQaRun);
    const total = Number(totalRows[0]?.total ?? 0);

    const rows: {
      runId: string;
      createdAt: Date | null;
      total: number | string;
      passed: number | string;
    }[] = await this.db
      .select({
        runId: goldenQaRun.runId,
        createdAt: min(goldenQaRun.createdAt),
        total: count(),
        passed: sql<number>`count(*) filter (where ${goldenQaRun.passed})`,
      })
      .from(goldenQaRun)
      .groupBy(goldenQaRun.runId)
      .orderBy(desc(min(goldenQaRun.createdAt)))
      .limit(pageSize)
      .offset((page - 1) * pageSize);

    const items: GoldenQaRunHistoryItem[] = rows.map(
      (row: { runId: string; createdAt: Date | null; total: number | string; passed: number | string }) => ({
        runId: row.runId,
        createdAt: row.createdAt ? new Date(row.createdAt).toISOString() : '',
        total: Number(row.total),
        passed: Number(row.passed),
      }),
    );

    return { items, total, page, pageSize };
  }

  private async findCase(id: string): Promise<GoldenQaCaseRow> {
    const rows: GoldenQaCaseRow[] = await this.db
      .select()
      .from(goldenQa)
      .where(eq(goldenQa.id, id))
      .limit(1);
    const found = rows[0];
    if (!found) {
      throw new NotFoundException('用例不存在');
    }
    return found;
  }

  /** 断言：期望来源关键字命中 + 期望关键词逐字出现 */
  private evaluate(item: GoldenQaCaseRow, response: ChatResponse): CaseAssertion {
    const titles: string[] = response.sources.map(
      (source: SourceReference) => source.materialTitle,
    );
    const matchedTitles: string[] = Array.from(new Set(titles));
    const failures: string[] = [];

    const keyword = item.expectedMaterialKeyword?.trim() ?? '';
    if (keyword) {
      const normalizedKeyword = normalizeForMatch(keyword);
      const hit = titles.some((title: string) =>
        normalizeForMatch(title).includes(normalizedKeyword),
      );
      if (!hit) {
        failures.push(`未命中来源: ${keyword}`);
      }
    }

    const expectedKeywords: string[] = (item.expectedKeywords ?? [])
      .map((value: string) => value.trim())
      .filter((value: string) => value.length > 0);
    if (expectedKeywords.length > 0) {
      const missing: string[] = expectedKeywords.filter(
        (value: string) => !response.answer.includes(value),
      );
      if (missing.length > 0) {
        failures.push(`缺少关键词: ${missing.join('、')}`);
      }
    }

    if (failures.length > 0) {
      return { passed: false, detail: failures.join('；'), matchedTitles };
    }
    return {
      passed: true,
      detail: `断言全部通过：来源 ${matchedTitles.length} 条，关键词 ${expectedKeywords.length} 个`,
      matchedTitles,
    };
  }
}
