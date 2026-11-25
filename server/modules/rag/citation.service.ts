import { Injectable } from '@nestjs/common';

/** 参与行号定位的来源（与 prompt 中的 [资料N] 顺序一致） */
export interface CitationSource {
  materialTitle: string;
  sectionTitle: string | null;
  content: string;
}

export interface CitationResult {
  /** 脚注已补上「第N行」的答案 */
  answer: string;
  /** key = CitationSource 下标，value = 1-based 行号 */
  lineNumbers: Map<number, number>;
}

/** 匹配「（来源：X / Y）」「[来源：X / Y]」「（来源：X）」等脚注 */
const FOOTNOTE_PATTERN = /([（(【\[])\s*来源\s*[:：]\s*([^）)】\]]+?)\s*([）)】\]])/gu;
/** 脚注里已带行号时不再改写（幂等） */
const LINE_MARKER = /第\s*\d+\s*行/u;
/** 结论句的边界，用于取脚注之前最近一句 */
const SENTENCE_BREAK = /[。；;！!？?\n]/u;
const MIN_SENTENCE_LENGTH = 6;
const FALLBACK_CONTEXT_LENGTH = 60;
const CJK_RUN = /[\u4e00-\u9fa5]+/gu;
const LATIN_WORD = /[a-zA-Z0-9][a-zA-Z0-9._-]*/gu;
const MAX_KEYWORDS = 200;

/** 停用词：命中它们既无法定位行，又会把无关行刷成高分 */
const STOPWORDS = new Set([
  '的',
  '了',
  '和',
  '与',
  '及',
  '在',
  '是',
  '有',
  '为',
  '对',
  '也',
  '就',
  '都',
  '而',
  '或',
  '这个',
  '那个',
  '这些',
  '那些',
  '我们',
  '你们',
  '他们',
  '可以',
  '需要',
  '应该',
  '进行',
  '根据',
  '按照',
  '以及',
  '其中',
  '对于',
  '关于',
  '资料',
  '来源',
  '文档',
  '章节',
  '原文',
  'the',
  'and',
  'for',
  'with',
  'that',
  'this',
  'from',
  'are',
  'was',
]);

function normalizeTitle(text: string): string {
  return text.replace(/\s+/gu, '').toLowerCase();
}

/** 文档名互相包含即视为同一份材料（大小写与空白不敏感） */
function titleMatches(left: string, right: string): boolean {
  const a = normalizeTitle(left);
  const b = normalizeTitle(right);
  if (!a || !b) return false;
  return a.includes(b) || b.includes(a);
}

function sectionMatches(sectionTitle: string | null, target: string): boolean {
  if (!target) return true;
  if (!sectionTitle) return false;
  return titleMatches(sectionTitle, target);
}

/** 取脚注之前最近一句（到上一个标点为止）；过短时回退到最近一段文本 */
function lastSentenceBefore(answer: string, offset: number): string {
  const before = answer.slice(0, offset);
  const segments = before.split(SENTENCE_BREAK);
  const last = (segments[segments.length - 1] ?? '').trim();
  if (last.length >= MIN_SENTENCE_LENGTH) return last;
  return before.slice(-FALLBACK_CONTEXT_LENGTH).trim();
}

/** 中文按 2-4 字片段、英文按词取关键词，过滤停用词 */
function extractKeywords(text: string): string[] {
  const keywords = new Set<string>();

  for (const word of text.match(LATIN_WORD) ?? []) {
    const lower = word.toLowerCase();
    if (lower.length >= 2 && !STOPWORDS.has(lower)) keywords.add(lower);
  }

  for (const run of text.match(CJK_RUN) ?? []) {
    if (run.length >= 2 && run.length <= 6 && !STOPWORDS.has(run)) keywords.add(run);
    const maxSize = Math.min(4, run.length);
    for (let size = 2; size <= maxSize; size += 1) {
      for (let start = 0; start + size <= run.length; start += 1) {
        const fragment = run.slice(start, start + size);
        if (!STOPWORDS.has(fragment)) keywords.add(fragment);
      }
    }
  }

  return Array.from(keywords).slice(0, MAX_KEYWORDS);
}

/** 在来源正文里找命中关键词最多的一行，返回 1-based 行号；0 表示没有命中 */
function findBestLine(content: string, keywords: string[]): number {
  if (!content || keywords.length === 0) return 0;

  const lines = content.split(/\r?\n/u);
  let bestLine = 0;
  let bestScore = 0;

  lines.forEach((line: string, index: number) => {
    const normalized = line.toLowerCase();
    if (!normalized.trim()) return;
    let score = 0;
    for (const keyword of keywords) {
      if (normalized.includes(keyword)) score += 1;
    }
    if (score > bestScore) {
      bestScore = score;
      bestLine = index + 1;
    }
  });

  return bestScore > 0 ? bestLine : 0;
}

interface ResolvedCitation {
  index: number;
  docName: string;
  sectionName: string;
}

/**
 * 把答案里的脚注补成「（来源：文档名 / 章节 / 第N行）」，
 * 并按来源下标返回定位到的行号；匹配不到来源或命中行数为 0 时保持脚注原样，禁止编造行号。
 */
@Injectable()
export class CitationService {
  applyLineNumbers(answer: string, sources: CitationSource[]): CitationResult {
    const lineNumbers = new Map<number, number>();
    if (!answer || sources.length === 0) return { answer, lineNumbers };

    const rewritten = answer.replace(
      FOOTNOTE_PATTERN,
      (
        raw: string,
        open: string,
        inner: string,
        close: string,
        offset: number,
      ): string => {
        if (LINE_MARKER.test(inner)) return raw;

        const resolved = this.resolveCitation(sources, inner);
        if (!resolved) return raw;

        const keywords = extractKeywords(lastSentenceBefore(answer, offset));
        const line = findBestLine(sources[resolved.index].content, keywords);
        if (line <= 0) return raw;

        if (!lineNumbers.has(resolved.index)) lineNumbers.set(resolved.index, line);
        const sectionPart = resolved.sectionName ? ` / ${resolved.sectionName}` : '';
        return `${open}来源：${resolved.docName}${sectionPart} / 第${line}行${close}`;
      },
    );

    return { answer: rewritten, lineNumbers };
  }

  /** 只求每条来源的行号，不改写答案 */
  resolveSourceLineNumbers(answer: string, sources: CitationSource[]): Map<number, number> {
    return this.applyLineNumbers(answer, sources).lineNumbers;
  }

  /**
   * 把答案里的 [资料N] / [网页N] / [搜索N] 换成对应来源标题，
   * 避免读者只看到编号不知道是哪份资料；无对应来源的编号直接移除。
   */
  expandSourceMarkers(
    answer: string,
    options: { materialTitles: string[]; pageTitles: string[]; searchTitles: string[] },
  ): string {
    const replaceMarkers = (text: string, pattern: RegExp, titles: string[]): string =>
      text.replace(pattern, (_raw: string, digits: string): string => {
        const title = titles[Number(digits) - 1];
        return title ? `（${title.trim()}）` : '';
      });

    const replaced = replaceMarkers(
      replaceMarkers(
        replaceMarkers(answer, /\[资料\s*(\d+)\]/g, options.materialTitles),
        /\[网页\s*(\d+)\]/g,
        options.pageTitles,
      ),
      /\[搜索\s*(\d+)\]/g,
      options.searchTitles,
    );

    return replaced.replace(/[ \t\u3000]+(?=[。，；、！？\n])/g, '');
  }

  private resolveCitation(sources: CitationSource[], inner: string): ResolvedCitation | null {
    const parts = inner
      .split('/')
      .map((part: string) => part.trim())
      .filter((part: string) => part.length > 0);

    // 优先按「文档名 / 章节标题」拆分匹配，有章节时再按章节收窄
    if (parts.length > 0) {
      const docName = parts[0];
      const sectionName = parts.length > 1 ? parts[1] : '';
      const titleMatchesList = sources
        .map((source: CitationSource, index: number) => ({ source, index }))
        .filter((entry: { source: CitationSource; index: number }) =>
          titleMatches(entry.source.materialTitle, docName),
        );

      if (titleMatchesList.length > 0) {
        if (sectionName) {
          const narrowed = titleMatchesList.filter(
            (entry: { source: CitationSource; index: number }) =>
              sectionMatches(entry.source.sectionTitle, sectionName),
          );
          if (narrowed.length > 0) {
            return { index: narrowed[0].index, docName, sectionName };
          }
        }
        return { index: titleMatchesList[0].index, docName, sectionName };
      }
    }

    // 文档名本身含「/」时拆分不了，退回用整段脚注文本匹配文档名
    const wholeMatch = sources.findIndex((source: CitationSource) =>
      titleMatches(source.materialTitle, inner),
    );
    if (wholeMatch >= 0) {
      return { index: wholeMatch, docName: inner, sectionName: '' };
    }

    return null;
  }
}
