import { randomUUID } from 'crypto';
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  CapabilityService,
  DRIZZLE_DATABASE,
  type PostgresJsDatabase,
} from '@lark-apaas/fullstack-nestjs-core';
import { and, asc, count, desc, eq, inArray, isNotNull, isNull, lt, sql } from 'drizzle-orm';

import type {
  AdoptDraftResult,
  CreateDraftResult,
  FeedbackType,
  LowScoreQaListResult,
  OptimizationDraft,
  OptimizationDraftListResult,
  OptimizationDraftStatus,
  QaFeedbackListResult,
  QaHistoryItem,
  QualityGapItem,
  QualityGapListResult,
  QualityGapType,
  ScoreBreakdown,
  SuspectSource,
  SuspectSourceListResult,
  UpdateDraftRequest,
} from '@shared/api.interface';
import { LOW_SCORE_THRESHOLD, isFeedbackType } from '@shared/api.interface';
import { chunks, materials, optimizationDrafts, qaHistory } from '@server/database/schema';
import { FALLBACK_ANSWER, LLM_ERROR_ANSWER, isAnswerGrounded } from '../rag/answer-constants';
import { collectStreamText } from '../rag/capability-stream';
import { queryTokens } from '../rag/text-segmenter';
import {
  type QaHistoryRow,
  toOptimizationDraft,
  toQaHistoryItem,
  toScoreBreakdown,
  toTextArray,
} from './qa-history.mapper';
import { buildDraftPrompt, buildReviewPrompt } from './scoring-prompts';

const ANSWER_INSTANCE_ID = 'presales_answer_generator';
const CHUNK_LIMIT = 5;
const DRAFT_CHUNK_CHARS = 1200;
const REVIEW_CHUNK_CHARS = 800;
const RECALCULATE_LIMIT = 200;
const MAX_SCORE = 100;
/** 点踩重评时，AI 复核相对规则分最多允许上调的分值 */
const AI_UPLIFT_LIMIT = 15;

const SCORE_WEIGHTS = {
  faithfulness: 0.35,
  relevance: 0.25,
  completeness: 0.25,
  clarity: 0.15,
};

const CITATION_PATTERN = /\[(资料|网页|搜索)\d+\]/g;
const REFUSAL_PATTERN = /未提及|未在资料库中找到|无法读取/;
const STRUCTURE_PATTERN = /(^|\n)\s*(?:[-*•]|\d+[.、)])\s+/;
const TABLE_PATTERN = /\|[^\n]*\|/;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface RuleScoreInput {
  question: string;
  answer: string;
  isGrounded: boolean;
  relevanceScore: number;
  feedback: FeedbackType | null;
}

export interface RuleScoreResult {
  score: number;
  breakdown: ScoreBreakdown;
}

export interface QualityGapRow {
  [key: string]: unknown;
  question: string;
  occurrences: number | string;
  lowConfidenceCount: number | string;
  noEvidenceCount: number | string;
  negativeCount: number | string;
  lastAskedAt: string | Date | null;
  topMaterialTitle: string | null;
}

function toNumber(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function toIsoString(value: string | Date | null | undefined): string {
  if (value === null || value === undefined) return '';
  return value instanceof Date ? value.toISOString() : String(value);
}

function clampScore(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(MAX_SCORE, Math.round(value)));
}

function totalScore(breakdown: ScoreBreakdown): number {
  return clampScore(
    breakdown.faithfulness * SCORE_WEIGHTS.faithfulness +
      breakdown.relevance * SCORE_WEIGHTS.relevance +
      breakdown.completeness * SCORE_WEIGHTS.completeness +
      breakdown.clarity * SCORE_WEIGHTS.clarity,
  );
}

function countCitations(answer: string): number {
  return (answer.match(CITATION_PATTERN) ?? []).length;
}

function countParagraphs(answer: string): number {
  return answer
    .split(/\n{2,}/)
    .map((part: string) => part.trim())
    .filter((part: string) => part.length > 0).length;
}

function averageSentenceLength(answer: string): number {
  const sentences = answer
    .split(/[。！？!?；;\n]+/)
    .map((part: string) => part.trim())
    .filter((part: string) => part.length > 0);
  if (sentences.length === 0) return 0;
  const total = sentences.reduce((sum: number, part: string) => sum + part.length, 0);
  return total / sentences.length;
}

/** 规则评分：写入即出分，不依赖 AI */
export function computeRuleScore(input: RuleScoreInput): RuleScoreResult {
  const answer = input.answer ?? '';
  const hasStructure = STRUCTURE_PATTERN.test(answer) || TABLE_PATTERN.test(answer);
  const isRefusal = REFUSAL_PATTERN.test(answer);

  let faithfulness = input.isGrounded ? 70 : 20;
  faithfulness += Math.min(30, countCitations(answer) * 10);
  if (isRefusal) faithfulness = Math.max(faithfulness, 80);
  if (answer.includes(LLM_ERROR_ANSWER)) {
    faithfulness = 40;
  } else if (answer.includes(FALLBACK_ANSWER)) {
    faithfulness = 55;
  } else if (isRefusal) {
    faithfulness = Math.min(faithfulness, 85);
  }

  let relevance = input.relevanceScore > 0 ? input.relevanceScore * 100 : 20;

  const tokens = queryTokens(input.question);
  const lowerAnswer = answer.toLowerCase();
  const matched = tokens.filter((token: string) => lowerAnswer.includes(token)).length;
  const coverage = tokens.length > 0 ? matched / tokens.length : 0;
  let completeness = Math.min(60, (answer.length / 300) * 60) + coverage * 25;
  if (hasStructure) completeness += 15;

  let clarity = 60;
  const paragraphs = countParagraphs(answer);
  if (paragraphs >= 4) {
    clarity += 20;
  } else if (paragraphs >= 2) {
    clarity += 10;
  }
  if (hasStructure) clarity += 10;
  const averageLength = averageSentenceLength(answer);
  if (averageLength > 0 && averageLength <= 35) {
    clarity += 10;
  } else if (averageLength > 60) {
    clarity -= 10;
  }

  if (input.feedback === 'negative') {
    faithfulness -= 15;
    completeness -= 10;
  } else if (input.feedback === 'positive') {
    faithfulness += 5;
    completeness += 5;
  }

  relevance = Math.max(relevance, 0);

  const breakdown: ScoreBreakdown = {
    faithfulness: clampScore(faithfulness),
    relevance: clampScore(relevance),
    completeness: clampScore(completeness),
    clarity: clampScore(clarity),
  };

  return { score: totalScore(breakdown), breakdown };
}

function parseAiScore(text: string): ScoreBreakdown | null {
  const cleaned = text.replace(/```[a-zA-Z]*/g, '').replace(/```/g, '');
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start < 0 || end <= start) return null;

  try {
    const parsed: unknown = JSON.parse(cleaned.slice(start, end + 1));
    const breakdown = toScoreBreakdown(parsed);
    if (!breakdown) return null;
    return {
      faithfulness: clampScore(breakdown.faithfulness),
      relevance: clampScore(breakdown.relevance),
      completeness: clampScore(breakdown.completeness),
      clarity: clampScore(breakdown.clarity),
    };
  } catch {
    return null;
  }
}

function buildReason(breakdown: ScoreBreakdown, feedback: FeedbackType | null): string {
  const weaknesses: string[] = [];
  if (breakdown.faithfulness < 60) weaknesses.push('缺少可靠的来源依据标注');
  if (breakdown.relevance < 60) weaknesses.push('与问题相关性不足');
  if (breakdown.completeness < 60) weaknesses.push('关键信息覆盖不足');
  if (breakdown.clarity < 60) weaknesses.push('表达结构不够清晰');
  if (feedback === 'negative') weaknesses.push('用户反馈回答没有帮助');

  if (weaknesses.length === 0) return '评分偏低，建议补充更完整的标准答案。';
  return `评分短板：${weaknesses.join('；')}。`;
}

@Injectable()
export class ScoringService {
  private readonly logger = new Logger(ScoringService.name);

  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
    @Inject(CapabilityService) private readonly capabilityService: CapabilityService,
  ) {}

  /** 问答写入时调用：规则评分，返回待落库的分值 */
  scoreOnWrite(input: RuleScoreInput): RuleScoreResult {
    return computeRuleScore(input);
  }

  /** 点踩后重评：优先 AI 复核四维，失败回退规则分 */
  async rescoreAfterFeedback(
    id: string,
    feedback: FeedbackType,
    userId: string,
  ): Promise<{ score: number; breakdown: ScoreBreakdown | null }> {
    const row = await this.getQaRow(id);
    const ruleScore = computeRuleScore(this.toRuleInput(row, feedback));
    const aiBreakdown = await this.reviewWithAi(row, feedback);

    // 用户点踩时 AI 复核可以下调，但不应无依据地把分数拉高
    let breakdown = ruleScore.breakdown;
    let score = ruleScore.score;
    if (aiBreakdown) {
      const aiScore = totalScore(aiBreakdown);
      if (aiScore <= ruleScore.score + AI_UPLIFT_LIMIT) {
        breakdown = aiBreakdown;
        score = aiScore;
      }
    }

    await this.writeScore(id, score, breakdown, userId);
    return { score, breakdown };
  }

  async listLowScore(params: {
    page: number;
    pageSize: number;
    threshold?: number;
  }): Promise<LowScoreQaListResult> {
    const threshold = params.threshold ?? LOW_SCORE_THRESHOLD;
    const where = and(lt(qaHistory.score, threshold), isNotNull(qaHistory.scoreUpdatedAt));
    const offset = (params.page - 1) * params.pageSize;

    const rows = await this.db
      .select()
      .from(qaHistory)
      .where(where)
      .orderBy(asc(qaHistory.score), desc(qaHistory.createdAt))
      .limit(params.pageSize)
      .offset(offset);

    const totalRows = await this.db.select({ total: count() }).from(qaHistory).where(where);

    return {
      items: rows.map((row: QaHistoryRow): QaHistoryItem => toQaHistoryItem(row)),
      total: Number(totalRows[0]?.total ?? 0),
      page: params.page,
      pageSize: params.pageSize,
    };
  }

  /** 全部问答（不限分数、不限用户），供运营从任意问答收录 FAQ */
  async listQaFeedback(params: {
    page: number;
    pageSize: number;
    feedback?: 'positive' | 'negative' | 'none';
  }): Promise<QaFeedbackListResult> {
    const page = Math.max(params.page, 1);
    const pageSize = Math.min(Math.max(params.pageSize, 1), 100);
    const where =
      params.feedback === undefined
        ? undefined
        : params.feedback === 'none'
          ? isNull(qaHistory.feedback)
          : eq(qaHistory.feedback, params.feedback);
    const offset = (page - 1) * pageSize;

    const rows = await this.db
      .select()
      .from(qaHistory)
      .where(where)
      .orderBy(desc(qaHistory.createdAt))
      .limit(pageSize)
      .offset(offset);

    const totalRows = await this.db.select({ total: count() }).from(qaHistory).where(where);

    return {
      items: rows.map((row: QaHistoryRow): QaHistoryItem => toQaHistoryItem(row)),
      total: Number(totalRows[0]?.total ?? 0),
      page,
      pageSize,
    };
  }

  /**
   * 标记回答来源章节为疑似不可靠：在 chunks.metadata 上累加 suspect 相关键。
   * 非法 uuid 会被过滤，全部无效时直接返回 0。
   */
  async flagSuspectSources(chunkIds: string[], reason: string): Promise<number> {
    const validIds: string[] = Array.from(
      new Set(
        chunkIds
          .filter((id: string) => typeof id === 'string')
          .map((id: string) => id.trim())
          .filter((id: string) => UUID_PATTERN.test(id)),
      ),
    );
    if (validIds.length === 0) return 0;

    const updated = await this.db
      .update(chunks)
      .set({
        metadata: sql`coalesce(${chunks.metadata}, '{}'::jsonb) || jsonb_build_object(
          'suspect', true,
          'suspectReason', ${reason}::text,
          'suspectAt', now()::text,
          'suspectCount', coalesce((${chunks.metadata} ->> 'suspectCount')::int, 0) + 1
        )`,
        updatedAt: new Date(),
      })
      .where(inArray(chunks.id, validIds))
      .returning({ id: chunks.id });

    return updated.length;
  }

  /** 质量缺口：按归一问题聚合低置信度 / 无依据 / 被点踩的重复提问 */
  async listQualityGaps(params: {
    page: number;
    pageSize: number;
    type?: QualityGapType;
  }): Promise<QualityGapListResult> {
    const page = Math.max(params.page, 1);
    const pageSize = Math.min(Math.max(params.pageSize, 1), 100);
    const offset = (page - 1) * pageSize;

    const lowConfidenceHaving = sql`count(*) filter (where answer_confidence in ('low', 'none')) > 0`;
    const noEvidenceHaving = sql`count(*) filter (where is_grounded = false) > 0`;
    const negativeHaving = sql`count(*) filter (where feedback = 'negative') > 0`;
    const having =
      params.type === 'low-confidence'
        ? lowConfidenceHaving
        : params.type === 'no-evidence'
          ? noEvidenceHaving
          : params.type === 'negative'
            ? negativeHaving
            : sql`(${lowConfidenceHaving} or ${noEvidenceHaving} or ${negativeHaving})`;

    const rows = await this.db.execute<QualityGapRow>(sql`
      SELECT
        lower(btrim(question)) AS "question",
        count(*) AS "occurrences",
        count(*) FILTER (WHERE answer_confidence IN ('low', 'none')) AS "lowConfidenceCount",
        count(*) FILTER (WHERE is_grounded = false) AS "noEvidenceCount",
        count(*) FILTER (WHERE feedback = 'negative') AS "negativeCount",
        max(_created_at) AS "lastAskedAt",
        mode() WITHIN GROUP (ORDER BY (source_titles ->> 0)) AS "topMaterialTitle"
      FROM qa_history
      GROUP BY lower(btrim(question))
      HAVING ${having}
      ORDER BY "occurrences" DESC, "lastAskedAt" DESC
      LIMIT ${pageSize} OFFSET ${offset}
    `);

    const totalRows = await this.db.execute<{ [key: string]: unknown; total: number | string }>(sql`
      SELECT count(*) AS "total"
      FROM (
        SELECT lower(btrim(question)) AS "question"
        FROM qa_history
        GROUP BY lower(btrim(question))
        HAVING ${having}
      ) AS gap_groups
    `);

    const items: QualityGapItem[] = rows.map((row: QualityGapRow) => ({
      question: row.question,
      occurrences: toNumber(row.occurrences),
      lowConfidenceCount: toNumber(row.lowConfidenceCount),
      noEvidenceCount: toNumber(row.noEvidenceCount),
      negativeCount: toNumber(row.negativeCount),
      lastAskedAt: toIsoString(row.lastAskedAt),
      topMaterialTitle: row.topMaterialTitle ?? null,
    }));

    return { items, total: toNumber(totalRows[0]?.total), page, pageSize };
  }

  /** 疑似来源：被标记过的知识库章节 */
  async listSuspectSources(params: {
    page: number;
    pageSize: number;
  }): Promise<SuspectSourceListResult> {
    const page = Math.max(params.page, 1);
    const pageSize = Math.min(Math.max(params.pageSize, 1), 100);
    const offset = (page - 1) * pageSize;
    const where = sql`${chunks.metadata} ->> 'suspect' = 'true'`;

    const rows = await this.db
      .select({
        chunkId: chunks.id,
        materialId: chunks.materialId,
        materialTitle: materials.title,
        sectionTitle: chunks.sectionTitle,
        reason: sql<string | null>`${chunks.metadata} ->> 'suspectReason'`,
        flaggedAt: sql<string | null>`${chunks.metadata} ->> 'suspectAt'`,
        flagCount: sql<number>`coalesce((${chunks.metadata} ->> 'suspectCount')::int, 0)`,
      })
      .from(chunks)
      .innerJoin(materials, eq(chunks.materialId, materials.id))
      .where(where)
      .orderBy(desc(sql`${chunks.metadata} ->> 'suspectAt'`), asc(chunks.id))
      .limit(pageSize)
      .offset(offset);

    const totalRows = await this.db
      .select({ total: count() })
      .from(chunks)
      .innerJoin(materials, eq(chunks.materialId, materials.id))
      .where(where);

    const items: SuspectSource[] = rows.map(
      (row: {
        chunkId: string;
        materialId: string;
        materialTitle: string;
        sectionTitle: string | null;
        reason: string | null;
        flaggedAt: string | null;
        flagCount: number | string;
      }) => ({
        chunkId: row.chunkId,
        materialId: row.materialId,
        materialTitle: row.materialTitle,
        sectionTitle: row.sectionTitle ?? null,
        reason: row.reason ?? '',
        flaggedAt: row.flaggedAt ?? '',
        flagCount: toNumber(row.flagCount),
      }),
    );

    return { items, total: toNumber(totalRows[0]?.total), page, pageSize };
  }

  /** 解除疑似标记：只移除 suspect 相关键，保留 metadata 其他内容 */
  async clearSuspectSource(chunkId: string): Promise<void> {
    if (!UUID_PATTERN.test(chunkId)) throw new NotFoundException('来源章节不存在');

    const updated = await this.db
      .update(chunks)
      .set({
        metadata: sql`coalesce(${chunks.metadata}, '{}'::jsonb)
          - 'suspect' - 'suspectReason' - 'suspectAt' - 'suspectCount'`,
        updatedAt: new Date(),
      })
      .where(eq(chunks.id, chunkId))
      .returning({ id: chunks.id });

    if (updated.length === 0) throw new NotFoundException('来源章节不存在');
  }

  /** 历史问答回填：对尚未评分的记录按规则补分 */
  async recalculatePending(userId: string): Promise<{ updated: number }> {
    const rows = await this.db
      .select()
      .from(qaHistory)
      .where(isNull(qaHistory.scoreUpdatedAt))
      .orderBy(asc(qaHistory.createdAt))
      .limit(RECALCULATE_LIMIT);

    let updated = 0;
    for (const row of rows) {
      const result = computeRuleScore(this.toRuleInput(row, this.readFeedback(row)));
      await this.writeScore(row.id, result.score, result.breakdown, userId);
      updated += 1;
    }

    return { updated };
  }

  async listDrafts(params: {
    page: number;
    pageSize: number;
    status?: OptimizationDraftStatus;
  }): Promise<OptimizationDraftListResult> {
    const where = params.status ? eq(optimizationDrafts.status, params.status) : undefined;
    const offset = (params.page - 1) * params.pageSize;

    const rows = await this.db
      .select()
      .from(optimizationDrafts)
      .where(where)
      .orderBy(desc(optimizationDrafts.createdAt))
      .limit(params.pageSize)
      .offset(offset);

    const totalRows = await this.db
      .select({ total: count() })
      .from(optimizationDrafts)
      .where(where);

    return {
      items: rows.map((row): OptimizationDraft => toOptimizationDraft(row)),
      total: Number(totalRows[0]?.total ?? 0),
      page: params.page,
      pageSize: params.pageSize,
    };
  }

  async createDraft(qaId: string): Promise<CreateDraftResult> {
    const qa = await this.getQaRow(qaId);
    const feedback = this.readFeedback(qa);
    const ruleScore = computeRuleScore(this.toRuleInput(qa, feedback));
    const breakdown = toScoreBreakdown(qa.scoreBreakdown) ?? ruleScore.breakdown;
    const reason = buildReason(breakdown, feedback);

    const chunkContents = await this.loadChunkContents(
      qa.sourceChunkIds,
      DRAFT_CHUNK_CHARS,
    );
    const generated = await this.generateStandardAnswer({
      question: qa.question,
      answer: qa.answer,
      reason,
      chunkContents,
    });
    const materialIds = await this.loadMaterialIds(qa.sourceChunkIds);

    const inserted = await this.db
      .insert(optimizationDrafts)
      .values({
        id: randomUUID(),
        question: qa.question,
        standardAnswer: generated.answer,
        reason,
        sourceMaterialIds: materialIds,
        sourceQaIds: [qa.id],
        scoreData: { score: Number(qa.score), breakdown },
        status: 'pending',
        relMaterialId: materialIds[0] ?? null,
      })
      .returning();

    const row = inserted[0];
    if (!row) throw new BadRequestException('创建优化草稿失败');

    return { draft: toOptimizationDraft(row), answerSource: generated.source };
  }

  async updateDraft(id: string, dto: UpdateDraftRequest): Promise<OptimizationDraft> {
    const patch: Partial<typeof optimizationDrafts.$inferInsert> = {};
    if (dto.standardAnswer !== undefined) patch.standardAnswer = dto.standardAnswer;
    if (dto.reason !== undefined) patch.reason = dto.reason;
    if (dto.status !== undefined) patch.status = dto.status;

    if (Object.keys(patch).length === 0) {
      throw new BadRequestException('未提供可更新字段');
    }
    patch.updatedAt = new Date();

    const updated = await this.db
      .update(optimizationDrafts)
      .set(patch)
      .where(eq(optimizationDrafts.id, id))
      .returning();

    const row = updated[0];
    if (!row) throw new NotFoundException('优化草稿不存在');
    return toOptimizationDraft(row);
  }

  /** 采纳草稿：标准答案写回问答、重算分值、草稿置为已采纳 */
  async adoptDraft(id: string, userId: string): Promise<AdoptDraftResult> {
    return this.db.transaction(async (tx): Promise<AdoptDraftResult> => {
      const draftRows = await tx
        .select()
        .from(optimizationDrafts)
        .where(eq(optimizationDrafts.id, id))
        .limit(1);
      const draft = draftRows[0];
      if (!draft) throw new NotFoundException('优化草稿不存在');
      if (draft.status === 'adopted') throw new ConflictException('该草稿已采纳');

      const qaId = toTextArray(draft.sourceQaIds)[0];
      if (!qaId) throw new BadRequestException('草稿缺少来源问答，无法采纳');

      const qaRows = await tx
        .select()
        .from(qaHistory)
        .where(eq(qaHistory.id, qaId))
        .limit(1);
      const qa = qaRows[0];
      if (!qa) throw new NotFoundException('来源问答不存在');

      const answer = draft.standardAnswer;
      const isGrounded = isAnswerGrounded(answer);
      const result = computeRuleScore({
        question: qa.question,
        answer,
        isGrounded,
        relevanceScore: Number(qa.relevanceScore),
        feedback: this.readFeedback(qa),
      });

      const updatedQa = await tx
        .update(qaHistory)
        .set({
          answer,
          isGrounded,
          score: result.score,
          scoreBreakdown: result.breakdown,
          scoreUpdatedAt: new Date(),
          updatedAt: new Date(),
          updatedBy: userId,
        })
        .where(eq(qaHistory.id, qaId))
        .returning({ id: qaHistory.id });
      if (updatedQa.length === 0) throw new NotFoundException('来源问答不存在');

      const updatedDraft = await tx
        .update(optimizationDrafts)
        .set({ status: 'adopted', updatedAt: new Date() })
        .where(eq(optimizationDrafts.id, id))
        .returning({ id: optimizationDrafts.id });
      if (updatedDraft.length === 0) throw new NotFoundException('优化草稿不存在');

      return {
        draftId: id,
        qaId,
        score: result.score,
        scoreBreakdown: result.breakdown,
      };
    });
  }

  private toRuleInput(row: QaHistoryRow, feedback: FeedbackType | null): RuleScoreInput {
    return {
      question: row.question,
      answer: row.answer,
      isGrounded: row.isGrounded,
      relevanceScore: Number(row.relevanceScore),
      feedback,
    };
  }

  private readFeedback(row: QaHistoryRow): FeedbackType | null {
    return row.feedback && isFeedbackType(row.feedback) ? row.feedback : null;
  }

  private async getQaRow(id: string): Promise<QaHistoryRow> {
    const rows = await this.db.select().from(qaHistory).where(eq(qaHistory.id, id)).limit(1);
    const row = rows[0];
    if (!row) throw new NotFoundException('问答记录不存在');
    return row;
  }

  private async writeScore(
    id: string,
    score: number,
    breakdown: ScoreBreakdown,
    userId: string,
  ): Promise<void> {
    const updated = await this.db
      .update(qaHistory)
      .set({
        score,
        scoreBreakdown: breakdown,
        scoreUpdatedAt: new Date(),
        updatedAt: new Date(),
        updatedBy: userId,
      })
      .where(eq(qaHistory.id, id))
      .returning({ id: qaHistory.id });

    if (updated.length === 0) throw new NotFoundException('问答记录不存在');
  }

  private async reviewWithAi(
    row: QaHistoryRow,
    feedback: FeedbackType | null,
  ): Promise<ScoreBreakdown | null> {
    try {
      const chunkContents = await this.loadChunkContents(row.sourceChunkIds, REVIEW_CHUNK_CHARS);
      const prompt = buildReviewPrompt({
        question: row.question,
        answer: row.answer,
        isGrounded: row.isGrounded,
        feedback,
        chunkContents,
      });

      const stream = await this.capabilityService
        .load(ANSWER_INSTANCE_ID)
        .callStream('textGenerate', {
          system_prompt: prompt.systemPrompt,
          user_content: prompt.userContent,
        });
      const text = await collectStreamText(
        stream,
        (chunk: Record<string, unknown>) =>
          typeof chunk.content === 'string' ? chunk.content : '',
      );
      const parsed = parseAiScore(text);
      if (!parsed) {
        this.logger.warn(`AI 评分结果无法解析，回退规则评分: ${text.slice(0, 120)}`);
      }
      return parsed;
    } catch (error) {
      this.logger.warn(
        'AI 复核失败，回退规则评分',
        error instanceof Error ? error.message : String(error),
      );
      return null;
    }
  }

  private async generateStandardAnswer(params: {
    question: string;
    answer: string;
    reason: string;
    chunkContents: string[];
  }): Promise<{ answer: string; source: 'ai' | 'fallback' }> {
    try {
      const prompt = buildDraftPrompt(params);
      const stream = await this.capabilityService
        .load(ANSWER_INSTANCE_ID)
        .callStream('textGenerate', {
          system_prompt: prompt.systemPrompt,
          user_content: prompt.userContent,
        });
      const text = await collectStreamText(
        stream,
        (chunk: Record<string, unknown>) =>
          typeof chunk.content === 'string' ? chunk.content : '',
      );
      if (!text) throw new Error('标准答案生成结果为空');
      return { answer: text, source: 'ai' };
    } catch (error) {
      this.logger.warn(
        '标准答案 AI 生成失败，回退为原回答',
        error instanceof Error ? error.message : String(error),
      );
      return { answer: params.answer, source: 'fallback' };
    }
  }

  private async loadChunkContents(sourceChunkIds: unknown, maxChars: number): Promise<string[]> {
    const ids = toTextArray(sourceChunkIds).slice(0, CHUNK_LIMIT);
    if (ids.length === 0) return [];

    const rows = await this.db
      .select({ content: chunks.content })
      .from(chunks)
      .where(inArray(chunks.id, ids));

    return rows.map((row: { content: string }) => row.content.slice(0, maxChars));
  }

  private async loadMaterialIds(sourceChunkIds: unknown): Promise<string[]> {
    const ids = toTextArray(sourceChunkIds);
    if (ids.length === 0) return [];

    const rows = await this.db
      .select({ materialId: chunks.materialId })
      .from(chunks)
      .where(inArray(chunks.id, ids));

    const unique = new Set<string>(rows.map((row: { materialId: string }) => row.materialId));
    return Array.from(unique);
  }
}
