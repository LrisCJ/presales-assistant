import { Inject, Injectable } from '@nestjs/common';
import { DRIZZLE_DATABASE, type PostgresJsDatabase } from '@lark-apaas/fullstack-nestjs-core';
import { desc, eq } from 'drizzle-orm';

import { faqItems } from '@server/database/schema';
import { queryTokens } from '../rag/text-segmenter';

const MIN_QUESTION_TOKENS = 2;
const MATCH_THRESHOLD = 0.55;
const MIN_COVERAGE = 0.5;
const MIN_COVERAGE_WITH_KEYWORD = 0.35;
const MAX_CANDIDATES = 500;
const KEYWORD_SPLIT = /[,，;；\n]+/;

export interface FaqMatch {
  faqId: string;
  question: string;
  answer: string;
  score: number;
}

interface FaqCandidate {
  id: string;
  question: string;
  keywords: string;
  answer: string;
}

interface CandidateScore {
  score: number;
  coverage: number;
  keywordHits: number;
}

function splitKeywords(keywords: string): string[] {
  return keywords
    .split(KEYWORD_SPLIT)
    .map((item: string) => item.trim())
    .filter((item: string) => item.length > 0);
}

/** 二元组覆盖率 0.6 + 关键词命中率 0.4；无关键词时只看覆盖率 */
function scoreCandidate(
  question: string,
  tokens: string[],
  candidate: FaqCandidate,
): CandidateScore {
  const faqTokens = new Set<string>(queryTokens(candidate.question));
  if (faqTokens.size === 0) return { score: 0, coverage: 0, keywordHits: 0 };

  const hits = tokens.filter((token: string) => faqTokens.has(token)).length;
  const coverage = hits / tokens.length;

  const keywords = splitKeywords(candidate.keywords);
  if (keywords.length === 0) return { score: coverage, coverage, keywordHits: 0 };

  const lowerQuestion = question.toLowerCase();
  const keywordHits = keywords.filter((keyword: string) =>
    lowerQuestion.includes(keyword.toLowerCase()),
  ).length;

  return {
    score: 0.6 * coverage + 0.4 * (keywordHits / keywords.length),
    coverage,
    keywordHits,
  };
}

@Injectable()
export class FaqMatcherService {
  constructor(@Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase) {}

  /** 回答前匹配已审核 FAQ，命中阈值返回标准答案 */
  async match(question: string): Promise<FaqMatch | null> {
    const tokens = queryTokens(question);
    if (tokens.length < MIN_QUESTION_TOKENS) return null;

    const candidates: FaqCandidate[] = await this.db
      .select({
        id: faqItems.id,
        question: faqItems.question,
        keywords: faqItems.keywords,
        answer: faqItems.answer,
      })
      .from(faqItems)
      .where(eq(faqItems.status, 'approved'))
      .orderBy(desc(faqItems.updatedAt))
      .limit(MAX_CANDIDATES);

    let best: FaqMatch | null = null;

    for (const candidate of candidates) {
      const scored = scoreCandidate(question, tokens, candidate);
      const coverageGate =
        scored.keywordHits > 0 ? MIN_COVERAGE_WITH_KEYWORD : MIN_COVERAGE;
      if (scored.score < MATCH_THRESHOLD || scored.coverage < coverageGate) continue;
      if (best && best.score >= scored.score) continue;

      best = {
        faqId: candidate.id,
        question: candidate.question,
        answer: candidate.answer,
        score: Number(scored.score.toFixed(4)),
      };
    }

    return best;
  }
}
