import {
  CONFIDENCE_LEVEL_LABELS,
  type ConfidenceLevel,
  type EvidenceItem,
  type GuardrailReason,
  type SourceConflict,
  type VerificationInfo,
  type VerificationQuestionType,
} from '@shared/api.interface';
import type { SearchIntent } from '../web-search/search-intent';

/** 知识库分块视为强依据的相关度下限 */
const KB_STRONG_SCORE = 0.6;
const MAX_EVIDENCE_ITEMS = 8;

export interface VerificationChunk {
  materialTitle: string;
  score: number;
}

export interface VerificationPage {
  title: string;
  url: string;
}

export interface VerificationSearchResult {
  title: string;
  url: string;
}

export interface VerificationInput {
  intent: SearchIntent;
  chunks: VerificationChunk[];
  webPages: VerificationPage[];
  searchResults: VerificationSearchResult[];
  unreadableUrls: string[];
  searchSkippedReason: string | null;
  faqQuestion?: string;
  /** 多来源互相矛盾的字段 */
  conflicts?: SourceConflict[];
  /** 规格/参数/表格类问题：要求逐字摘录 */
  verbatim?: boolean;
}

export interface SectionSources {
  webPages: VerificationPage[];
  searchResults: VerificationSearchResult[];
}

/** 适配/兼容类问题必须有实际支持数据，其余归为可做理论分析的类别 */
export function toQuestionType(intent: SearchIntent): VerificationQuestionType {
  return intent === 'adapter' ? 'compatibility' : 'theory';
}

export function buildEvidence(input: VerificationInput): EvidenceItem[] {
  const items: EvidenceItem[] = [];
  const seen = new Set<string>();

  if (input.faqQuestion) {
    items.push({ kind: 'faq', label: input.faqQuestion, ref: null });
  }

  for (const chunk of input.chunks) {
    const label = chunk.materialTitle.trim();
    if (!label || seen.has(`kb:${label}`)) continue;
    seen.add(`kb:${label}`);
    items.push({ kind: 'kb', label, ref: null });
  }

  for (const page of input.webPages) {
    if (seen.has(`web:${page.url}`)) continue;
    seen.add(`web:${page.url}`);
    items.push({ kind: 'web', label: page.title.trim() || page.url, ref: page.url });
  }

  input.searchResults.forEach((item: VerificationSearchResult, index: number) => {
    if (seen.has(`search:${item.url}`)) return;
    seen.add(`search:${item.url}`);
    items.push({
      kind: 'search',
      label: `[搜索${index + 1}] ${item.title.trim() || item.url}`,
      ref: item.url,
    });
  });

  return items.slice(0, MAX_EVIDENCE_ITEMS);
}

function bestKbScore(chunks: VerificationChunk[]): number {
  return chunks.reduce(
    (best: number, chunk: VerificationChunk) => Math.max(best, chunk.score),
    0,
  );
}

/**
 * 置信度只按证据强度给，不采信模型自评：
 * 网页原文或强相关知识库＝高；弱相关知识库或仅联网搜索＝中；无任何依据＝无已验证数据。
 */
function resolveConfidence(
  questionType: VerificationQuestionType,
  input: VerificationInput,
): ConfidenceLevel {
  const hasKb = input.chunks.length > 0;
  const hasWeb = input.webPages.length > 0;
  const hasSearch = input.searchResults.length > 0;

  if (questionType === 'compatibility') {
    if (!hasKb && !hasWeb) return 'none';
    return hasKb && bestKbScore(input.chunks) >= KB_STRONG_SCORE ? 'high' : 'medium';
  }

  if (hasWeb) return 'high';
  if (hasKb && bestKbScore(input.chunks) >= KB_STRONG_SCORE) return 'high';
  if (hasKb || hasSearch) return 'medium';
  if (input.unreadableUrls.length > 0) return 'low';
  return 'none';
}

function resolveGuardrail(
  questionType: VerificationQuestionType,
  input: VerificationInput,
): GuardrailReason {
  const hasKb = input.chunks.length > 0;
  const hasWeb = input.webPages.length > 0;
  const hasSearch = input.searchResults.length > 0;

  if (questionType === 'compatibility' && !hasKb && !hasWeb) {
    return 'compatibility-blocked';
  }
  if (!hasKb && !hasWeb && !hasSearch) {
    return input.searchSkippedReason ? 'search-unavailable' : 'no-kb-data';
  }
  return 'none';
}

export function buildVerification(input: VerificationInput): VerificationInfo {
  const questionType = toQuestionType(input.intent);
  const conflicts: SourceConflict[] = input.conflicts ?? [];
  return {
    questionType,
    // 存在来源冲突时置信度强制降为低，护栏原因保持原判定
    confidence: conflicts.length > 0 ? 'low' : resolveConfidence(questionType, input),
    evidence: buildEvidence(input),
    guardrail: resolveGuardrail(questionType, input),
    verbatim: input.verbatim === true,
    conflicts,
  };
}

const CONFIDENCE_RATIONALE = '判定规则：知识库或网页原文直接支持＝高；仅联网搜索或间接推导＝中；依据不足或存在冲突＝低；无任何可验证数据＝需实测验证。';

function evidenceLines(verification: VerificationInfo): string[] {
  const lines = verification.evidence.map((item: EvidenceItem) => {
    const suffix = item.ref ? `（${item.ref}）` : '';
    const kindLabel =
      item.kind === 'kb'
        ? '知识库'
        : item.kind === 'web'
          ? '网页'
          : item.kind === 'search'
            ? '联网搜索'
            : 'FAQ库';
    return `- ${kindLabel}：${item.label}${suffix}`;
  });

  if (verification.confidence === 'none') {
    const related = lines.length > 0 ? lines.join('；') : '无';
    return [
      '- 无直接支撑该结论的原文依据。',
      `- 检索到的相关资料（未包含该结论）：${related}`,
    ];
  }

  if (lines.length === 0) {
    lines.push('- 本次回答没有可引用的资料来源，未做任何推测。');
  }
  return lines;
}

/** 答案自述缺少依据时（未提及 / 需实测 / 无已验证数据），置信度必须同步降级 */
const NO_EVIDENCE_PATTERN =
  /未(明确)?提及|未(明确)?说明|未(明确)?给出|未在资料库中找到|无已验证数据|没有可支撑|未找到相关|无法确认|需实测/;

/** 结论段：到「依据与证据 / 置信度 / 参考链接」之前 */
const CONCLUSION_BLOCK =
  /(?:^|\n)\s*(?:#{1,4}\s*)?结论\s*\n([\s\S]*?)(?=\n\s*(?:#{1,4}\s*)?(?:依据与证据|依据|置信度|参考链接)\s*(?:\n|$)|$)/;

const SENTENCE_SPLIT = /(?<=[。！？；\n])/;

const CITATION_PATTERN = /（来源[:：]|\(来源[:：]/;

/**
 * 答案是否整体自述无依据：结论首句就自述未提及 / 无法确认时直接降级；
 * 结论主体有带引用的肯定结论、仅个别句补充限制时不降级。
 */
export function answerIndicatesNoEvidence(answer: string): boolean {
  const matched = CONCLUSION_BLOCK.exec(answer);
  const scope: string = matched ? matched[1] : answer;
  const sentences: string[] = scope
    .split(SENTENCE_SPLIT)
    .map((item: string) => item.trim())
    .filter((item: string) => item.length > 0);
  if (sentences.length === 0) return NO_EVIDENCE_PATTERN.test(scope);
  const [first] = sentences;
  if (NO_EVIDENCE_PATTERN.test(first)) return true;
  const negatives: number = sentences.filter((item: string) =>
    NO_EVIDENCE_PATTERN.test(item),
  ).length;
  const positives: number = sentences.filter(
    (item: string) => !NO_EVIDENCE_PATTERN.test(item) && CITATION_PATTERN.test(item),
  ).length;
  if (positives > 0 && positives >= negatives) return false;
  if (negatives > 0) return true;
  return NO_EVIDENCE_PATTERN.test(scope);
}

function linkLines(sources: SectionSources): string[] {
  const lines: string[] = [];
  for (const page of sources.webPages) {
    lines.push(`- 网页：${page.title.trim() || page.url} - ${page.url}`);
  }
  sources.searchResults.forEach((item: VerificationSearchResult, index: number) => {
    lines.push(`- [搜索${index + 1}] ${item.title.trim() || item.url} - ${item.url}`);
  });
  if (lines.length === 0) {
    lines.push('- 无外部链接可引用，依据来自知识库或 FAQ 标准答案。');
  }
  return lines;
}

/**
 * 保证回答按「结论 / 依据与证据 / 置信度 / 参考链接」四段呈现：
 * 模型已写的段落保留原文，缺失的段落由服务端补齐，链接清单始终以服务端结果为准。
 */
export function applyAnswerSections(
  answer: string,
  verification: VerificationInfo,
  sources: SectionSources,
): string {
  const body = overrideConfidenceSection(answer.trim(), verification);
  const blocks: string[] = [];

  if (body.startsWith('结论')) {
    blocks.push(body);
  } else {
    blocks.push(`结论\n${body}`);
  }

  if (!body.includes('依据与证据')) {
    blocks.push(`依据与证据\n${evidenceLines(verification).join('\n')}`);
  }

  if (!body.includes('置信度')) {
    blocks.push(
      `置信度\n总体：${CONFIDENCE_LEVEL_LABELS[verification.confidence]}\n${CONFIDENCE_RATIONALE}`,
    );
  }

  if (!body.includes('参考链接') && !body.includes('参考资料链接')) {
    blocks.push(`参考链接\n${linkLines(sources).join('\n')}`);
  }

  return blocks.join('\n\n');
}

/**
 * 置信度由服务端判定，模型自评不可采信：
 * 判定为低/无依据时直接改写答案里的「置信度」段，避免正文写「高」而徽标显示无依据。
 */
function overrideConfidenceSection(
  answer: string,
  verification: VerificationInfo,
): string {
  if (verification.confidence !== 'low' && verification.confidence !== 'none') {
    return answer;
  }
  const section = /(^|\n)(#{0,3}\s*置信度[^\n]*\n)([\s\S]*?)(?=\n#{0,3}\s*(?:参考链接|参考资料链接)|$)/;
  if (!section.test(answer)) return answer;
  return answer.replace(
    section,
    (_match, lead: string, head: string) =>
      `${lead}${head}总体：${CONFIDENCE_LEVEL_LABELS[verification.confidence]}\n${CONFIDENCE_RATIONALE}`,
  );
}
