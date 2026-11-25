import type {
  GuardrailReason,
  OptimizationDraft,
  OptimizationDraftScoreData,
  OptimizationDraftStatus,
  QaHistoryItem,
  ScoreBreakdown,
} from '@shared/api.interface';
import {
  GUARDRAIL_REASONS,
  isConfidenceLevel,
  isFeedbackType,
  isOptimizationDraftStatus,
  isVerificationQuestionType,
  OPTIMIZATION_DRAFT_STATUSES,
} from '@shared/api.interface';
import { optimizationDrafts, qaHistory } from '@server/database/schema';

export type QaHistoryRow = typeof qaHistory.$inferSelect;
export type OptimizationDraftRow = typeof optimizationDrafts.$inferSelect;

export function toTextArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item: unknown): item is string => typeof item === 'string');
}

export function toScoreBreakdown(value: unknown): ScoreBreakdown | null {
  if (typeof value !== 'object' || value === null) return null;
  const record = value as Record<string, unknown>;
  const faithfulness = record.faithfulness;
  const relevance = record.relevance;
  const completeness = record.completeness;
  const clarity = record.clarity;

  const values = [faithfulness, relevance, completeness, clarity];
  if (values.some((item: unknown) => typeof item !== 'number' || !Number.isFinite(item))) {
    return null;
  }

  return {
    faithfulness: Number(faithfulness),
    relevance: Number(relevance),
    completeness: Number(completeness),
    clarity: Number(clarity),
  };
}

function toDraftScoreData(value: unknown): OptimizationDraftScoreData | null {
  if (typeof value !== 'object' || value === null) return null;
  const record = value as Record<string, unknown>;
  if (typeof record.score !== 'number' || !Number.isFinite(record.score)) return null;
  const breakdown = toScoreBreakdown(record.breakdown);
  if (!breakdown) return null;
  return { score: Number(record.score), breakdown };
}

function toDraftStatus(value: string): OptimizationDraftStatus {
  return isOptimizationDraftStatus(value) ? value : OPTIMIZATION_DRAFT_STATUSES[0];
}

function toGuardrail(value: string | null): GuardrailReason | null {
  if (!value) return null;
  return (GUARDRAIL_REASONS as readonly string[]).includes(value)
    ? (value as GuardrailReason)
    : null;
}

export function toQaHistoryItem(row: QaHistoryRow): QaHistoryItem {
  return {
    id: row.id,
    question: row.question,
    answer: row.answer,
    sourceTitles: toTextArray(row.sourceTitles),
    isGrounded: row.isGrounded,
    relevanceScore: Number(row.relevanceScore),
    feedback: row.feedback && isFeedbackType(row.feedback) ? row.feedback : null,
    score: Number(row.score),
    scoreBreakdown: toScoreBreakdown(row.scoreBreakdown),
    scoreUpdatedAt: row.scoreUpdatedAt ? row.scoreUpdatedAt.toISOString() : null,
    answerConfidence:
      row.answerConfidence && isConfidenceLevel(row.answerConfidence)
        ? row.answerConfidence
        : null,
    guardrail: toGuardrail(row.guardrail),
    questionType:
      row.questionType && isVerificationQuestionType(row.questionType)
        ? row.questionType
        : null,
    correction: row.correction ?? null,
    sessionId: row.sessionId,
    createdAt: row.createdAt.toISOString(),
  };
}

export function toOptimizationDraft(row: OptimizationDraftRow): OptimizationDraft {
  return {
    id: row.id,
    question: row.question,
    standardAnswer: row.standardAnswer,
    reason: row.reason ?? null,
    sourceMaterialIds: toTextArray(row.sourceMaterialIds),
    sourceQaIds: toTextArray(row.sourceQaIds),
    scoreData: toDraftScoreData(row.scoreData),
    status: toDraftStatus(row.status),
    relMaterialId: row.relMaterialId ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
