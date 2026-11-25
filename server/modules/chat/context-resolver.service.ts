import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  DRIZZLE_DATABASE,
  CapabilityService,
  type PostgresJsDatabase,
} from '@lark-apaas/fullstack-nestjs-core';
import { and, desc, eq } from 'drizzle-orm';

import type { ContextResolution } from '@shared/api.interface';
import { qaHistory } from '@server/database/schema';
import { collectStreamText } from '../rag/capability-stream';
import { extractIdentifiers } from '../rag/text-segmenter';

const RESOLVE_INSTANCE_ID = 'presales_answer_generator';
const RESOLVE_TIMEOUT_MS = 12000;
const MAX_TURNS = 2;
const ANSWER_EXCERPT_CHARS = 480;

/** 指代词：出现即说明本轮依赖上文才能确定主体 */
const PRONOUN_PATTERN =
  /(它们?|这个|那个|这款|那款|该产品|该型号|该系列|这些|那些|此型号|上述|上面|前述|刚才|前面提到|以上)/;
/** 承接式开头：那 / 还有 / 另外 / 再… */
const LEAD_PATTERN = /^(那|那么|还有|另外|再|所以|因此|然后|而且|以及|如果)/;
/** 省略主语的短问，如「支持 PoE 吗」「有几个网口」 */
const SHORT_QUESTION_PATTERN =
  /(吗|呢|多少|几个|支持|兼容|有没有|是否|能不能|可以不|怎么样|\?|？)/;
/** 自带型号（J4011 / R1125 / AGX Orin 等）的问题视为自足 */
const MODEL_TOKEN_PATTERN = /\b[A-Za-z]{1,4}\d{2,5}\b/;
/** 自带 SKU（9-11 位数字）的问题视为自足 */
const SKU_TOKEN_PATTERN = /\b\d{9,11}\b/;
const URL_PATTERN = /https?:\/\//i;
const SELF_CONTAINED_MAX_CHARS = 40;

interface HistoryTurn {
  question: string;
  answer: string;
}

interface AiResolution {
  needsContext: boolean;
  standaloneQuestion: string;
  referencedTopics: string[];
}

function withTimeout<T>(task: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`${label}超时（${timeoutMs}ms）`));
    }, timeoutMs);

    task.then(
      (value: T) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error instanceof Error ? error : new Error(String(error)));
      },
    );
  });
}

function extractJsonObject(raw: string): string | null {
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  return raw.slice(start, end + 1);
}

function toRecord(value: unknown): Record<string, unknown> | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function parseAiResolution(raw: string): AiResolution | null {
  const jsonText = extractJsonObject(raw);
  if (!jsonText) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    return null;
  }

  const record = toRecord(parsed);
  if (!record) return null;

  const standalone =
    typeof record.standaloneQuestion === 'string' ? record.standaloneQuestion.trim() : '';
  if (standalone.length < 2 || standalone.length > 1000) return null;

  const rawTopics: unknown = record.referencedTopics;
  const referencedTopics: string[] = Array.isArray(rawTopics)
    ? rawTopics
        .filter((item: unknown): item is string => typeof item === 'string')
        .map((item: string) => item.trim())
        .filter((item: string) => item.length > 0)
        .slice(0, 5)
    : [];

  return {
    needsContext: record.needsContext !== false,
    standaloneQuestion: standalone,
    referencedTopics,
  };
}

/**
 * 判断问题是否需要结合上文。
 * 返回 null 表示按独立问题处理；返回字符串为判定依据。
 */
function detectFollowUp(question: string, hasHistory: boolean): string | null {
  if (!hasHistory) return null;
  const text = question.trim();
  if (!text) return null;

  // 自带链接 / SKU / 型号，或有足够篇幅，本身即可独立检索
  if (URL_PATTERN.test(text)) return null;
  if (SKU_TOKEN_PATTERN.test(text)) return null;
  if (MODEL_TOKEN_PATTERN.test(text)) return null;
  if (text.length > SELF_CONTAINED_MAX_CHARS) return null;

  const pronoun = text.match(PRONOUN_PATTERN);
  if (pronoun) return `含代词「${pronoun[0]}」`;

  const lead = text.match(LEAD_PATTERN);
  if (lead) return `承接上文开头「${lead[0]}」`;

  if (text.length <= 12 && SHORT_QUESTION_PATTERN.test(text)) return '省略主语的短问';

  return null;
}

/** 规则兜底：把上一轮问题里的型号/SKU 补进本轮问题 */
function resolveByRule(
  question: string,
  turns: HistoryTurn[],
): { standaloneQuestion: string; referencedTopics: string[] } | null {
  const existing: Set<string> = new Set(
    extractIdentifiers(question).map((item: string) => item.toLowerCase()),
  );

  for (let index = turns.length - 1; index >= 0; index -= 1) {
    const turn = turns[index];
    const identifiers: string[] = extractIdentifiers(turn.question);
    const missing: string[] = identifiers
      .filter((item: string) => !existing.has(item.toLowerCase()))
      .slice(0, 3);
    if (missing.length === 0) continue;
    return {
      standaloneQuestion: `${missing.join(' ')} ${question}`,
      referencedTopics: missing,
    };
  }

  return null;
}

@Injectable()
export class ContextResolverService {
  private readonly logger = new Logger(ContextResolverService.name);

  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
    @Inject(CapabilityService) private readonly capabilityService: CapabilityService,
  ) {}

  /**
   * 把本轮问题还原成可独立检索的问题：
   * 独立问题完全不读上文与调用模型；只有追问才结合最近两轮问答做改写。
   */
  async resolve(
    question: string,
    sessionId: string,
    userId: string,
  ): Promise<ContextResolution> {
    const text: string = question.trim();
    const turns: HistoryTurn[] = await this.loadTurns(sessionId, userId);
    const hint: string | null = detectFollowUp(text, turns.length > 0);

    if (!hint) {
      return {
        usedContext: false,
        standaloneQuestion: question,
        referencedTopics: [],
        reason: turns.length === 0 ? '会话首问' : '自身完整问题，不引用上文',
      };
    }

    const aiResolution: AiResolution | null = await this.resolveWithAi(text, turns);
    if (aiResolution && aiResolution.needsContext) {
      if (aiResolution.standaloneQuestion !== text) {
        return {
          usedContext: true,
          standaloneQuestion: aiResolution.standaloneQuestion,
          referencedTopics: aiResolution.referencedTopics,
          reason: `${hint}；结合上文补全`,
        };
      }
    }
    if (aiResolution && !aiResolution.needsContext) {
      return {
        usedContext: false,
        standaloneQuestion: question,
        referencedTopics: [],
        reason: `${hint}；判定无需引用上文`,
      };
    }

    const ruleResolution = resolveByRule(text, turns);
    if (ruleResolution) {
      return {
        usedContext: true,
        standaloneQuestion: ruleResolution.standaloneQuestion,
        referencedTopics: ruleResolution.referencedTopics,
        reason: `${hint}；按上文实体补全`,
      };
    }

    return {
      usedContext: false,
      standaloneQuestion: question,
      referencedTopics: [],
      reason: `${hint}；未能在上文定位实体，按原问题处理`,
    };
  }

  private async loadTurns(sessionId: string, userId: string): Promise<HistoryTurn[]> {
    if (!sessionId) return [];

    try {
      const conditions = [eq(qaHistory.sessionId, sessionId)];
      if (userId) {
        conditions.push(eq(qaHistory.userId, userId));
      }

      const rows = await this.db
        .select({
          question: qaHistory.question,
          answer: qaHistory.answer,
        })
        .from(qaHistory)
        .where(and(...conditions))
        .orderBy(desc(qaHistory.createdAt))
        .limit(MAX_TURNS);

      return rows.reverse().map((row: { question: string; answer: string }) => ({
        question: row.question,
        answer: row.answer,
      }));
    } catch (error) {
      this.logger.warn(
        `context turns load failed: reason=${error instanceof Error ? error.message : String(error)}`,
      );
      return [];
    }
  }

  private async resolveWithAi(
    question: string,
    turns: HistoryTurn[],
  ): Promise<AiResolution | null> {
    if (turns.length === 0) return null;

    const systemPrompt = [
      '你是售前问答系统的追问理解器。你的唯一任务是判断本轮问题是否需要借助上文，并在需要时把它改写成可以脱离上文独立检索的完整问题。',
      '规则：',
      '1. 只做指代消解与省略补全，不回答问题、不扩展问题、不改变提问意图，不要补充上文没有的型号、规格或数字。',
      '2. 补全的主体只能来自上文问答，优先取上文的型号、SKU、产品名。',
      '3. 本轮问题本身已能独立检索（自带明确主语）时，needsContext 置 false，standaloneQuestion 原样返回。',
      '4. 只输出一个 JSON 对象，不要解释、不要代码块：{"needsContext": true, "standaloneQuestion": "...", "referencedTopics": ["..."]}',
    ].join('\n');

    const historyText: string = turns
      .map(
        (turn: HistoryTurn, index: number) =>
          `第${index + 1}轮问题：${turn.question}\n第${index + 1}轮回答（节选）：${
            turn.answer.slice(0, ANSWER_EXCERPT_CHARS) || '（无内容）'
          }`,
      )
      .join('\n\n');

    const userContent = `${historyText}\n\n本轮问题：${question}`;

    try {
      const stream = await this.capabilityService
        .load(RESOLVE_INSTANCE_ID)
        .callStream('textGenerate', {
          system_prompt: systemPrompt,
          user_content: userContent,
        });
      const raw = await withTimeout(
        collectStreamText(stream, (chunk: Record<string, unknown>) => {
          const content = chunk.content;
          return typeof content === 'string' ? content : '';
        }),
        RESOLVE_TIMEOUT_MS,
        '追问理解',
      );

      const parsed = parseAiResolution(raw);
      if (!parsed) {
        this.logger.warn('context resolve json invalid, fallback to rule resolution');
      }
      return parsed;
    } catch (error) {
      this.logger.warn(
        `context resolve failed, fallback to rule resolution: reason=${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return null;
    }
  }
}
