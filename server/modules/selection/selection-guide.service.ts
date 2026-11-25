import { Injectable, Logger } from '@nestjs/common';

import type { SelectionGuideReference } from '@shared/api.interface';
import { PageIndexService } from '../pages/page-index.service';
import { extractIdentifiers, queryTokens } from '../rag/text-segmenter';

export interface SelectionGuideSource {
  url: string;
  label: string;
}

export const SELECTION_GUIDES: SelectionGuideSource[] = [
  {
    url: 'https://wiki.seeedstudio.com/cn/jetson-product-selection-guide/',
    label: 'Jetson 产品选型指南',
  },
  {
    url: 'https://wiki.seeedstudio.com/cn/jetson/camera-selection-guide/',
    label: 'Jetson 相机选型指南',
  },
  {
    url: 'https://wiki.seeedstudio.com/cn/jetson/accessories-selection-guide/',
    label: 'Jetson 配件选型指南',
  },
];

const SELECTION_INTENT_PATTERN =
  /(选型|选购|怎么选|帮我选|推荐|选哪|哪个|哪款|哪一款|哪套|挑一|对比|性价比|预算|入门|够用|便宜|搭配|配什么|买什么|更适合|更适|更好)/i;

const NOISE_TOKENS: string[] = [
  '选型',
  '选购',
  '推荐',
  '哪个',
  '哪款',
  '一款',
  '怎么',
  '帮我',
  '请问',
  '有没',
  '没有',
  '可以',
  '支持',
  '选择',
  '对比',
  '价格',
  '预算',
  '入门',
  '够用',
  '便宜',
  '性价',
  '价比',
  '适合',
  '搭配',
  '什么',
  '一下',
  '这台',
  '那款',
  '或者',
  '还是',
];

const MAX_KEYS = 32;
const MAX_ROWS_PER_BLOCK = 4;
const MAX_PARAGRAPHS = 6;
const SNIPPET_BUDGET = 2400;
const FULL_PAGE_THRESHOLD = 3000;

interface GuideBlock {
  header: string;
  rows: string[];
}

function countHits(line: string, keys: string[]): number {
  const lower: string = line.toLowerCase();
  let hits = 0;
  for (const key of keys) {
    if (lower.includes(key)) hits += 1;
  }
  return hits;
}

function splitTableBlocks(lines: string[]): GuideBlock[] {
  const blocks: GuideBlock[] = [];
  let current: string[] = [];
  for (const line of lines) {
    if (line.includes('|')) {
      current.push(line);
      continue;
    }
    if (current.length >= 2) {
      blocks.push({ header: current[0], rows: current.slice(1) });
    }
    current = [];
  }
  if (current.length >= 2) {
    blocks.push({ header: current[0], rows: current.slice(1) });
  }
  return blocks;
}

export function pickGuideSnippet(
  text: string,
  keys: string[],
  modelTokens: string[] = [],
): { snippet: string; matchedLines: number } {
  const lines: string[] = text
    .split(/\r?\n/)
    .map((line: string) => line.trim())
    .filter((line: string) => line.length > 0 && !line.startsWith('|---'));
  if (keys.length === 0) return { snippet: '', matchedLines: 0 };

  if (text.length <= FULL_PAGE_THRESHOLD) {
    const hitLines: number = lines.filter((line: string) => countHits(line, keys) > 0).length;
    if (hitLines === 0) return { snippet: '', matchedLines: 0 };
    return { snippet: text.slice(0, SNIPPET_BUDGET), matchedLines: hitLines };
  }

  const blocks: GuideBlock[] = splitTableBlocks(lines);
  const tableLines = new Set<string>();
  for (const block of blocks) {
    tableLines.add(block.header);
    for (const row of block.rows) tableLines.add(row);
  }

  const candidates: { score: number; text: string }[] = [];
  let matchedLines = 0;

  for (const block of blocks) {
    const scored = block.rows
      .map((row: string, index: number) => ({ row, index, score: countHits(row, keys) }))
      .filter((item: { score: number }) => item.score > 0)
      .sort((a: { score: number }, b: { score: number }) => b.score - a.score);
    if (scored.length === 0) continue;

    const picked = new Set<number>();
    for (const token of modelTokens) {
      const lower: string = token.toLowerCase();
      const hit = scored.find((item: { row: string }) => item.row.toLowerCase().includes(lower));
      if (hit) picked.add(hit.index);
    }
    for (const item of scored) {
      if (picked.size >= MAX_ROWS_PER_BLOCK) break;
      picked.add(item.index);
    }

    const selected = [...picked]
      .sort((a: number, b: number) => a - b)
      .map((index: number) => block.rows[index]);
    matchedLines += scored.length;
    const rowScores = scored.reduce((total: number, item: { score: number }) => total + item.score, 0);
    const truncated = selected.length < scored.length ? `（共命中 ${scored.length} 行，以下为最相关 ${selected.length} 行）` : '';
    candidates.push({
      score: rowScores,
      text: `${block.header}\n${selected.join('\n')}${truncated}`,
    });
  }

  const paragraphs = lines
    .filter((line: string) => !tableLines.has(line) && !line.includes('|'))
    .map((line: string, index: number) => ({ line, index, score: countHits(line, keys) }))
    .filter((item: { line: string; score: number }) => item.score > 0)
    .sort((a: { score: number }, b: { score: number }) => b.score - a.score)
    .slice(0, MAX_PARAGRAPHS);
  if (paragraphs.length > 0) {
    matchedLines += paragraphs.length;
    const keep = new Set<number>();
    for (const item of paragraphs) {
      keep.add(item.index - 2);
      keep.add(item.index - 1);
      keep.add(item.index);
      keep.add(item.index + 1);
      keep.add(item.index + 2);
    }
    const ordered = [...keep]
      .filter((index: number) => index >= 0 && index < lines.length)
      .sort((a: number, b: number) => a - b)
      .map((index: number) => lines[index])
      .filter((line: string) => !line.includes('|'));
    candidates.push({
      score: paragraphs.reduce((total: number, item: { score: number }) => total + item.score, 0),
      text: ordered.join(' / '),
    });
  }

  if (candidates.length === 0) return { snippet: '', matchedLines: 0 };

  const parts: string[] = [];
  let used = 0;
  for (const candidate of candidates.sort((a, b) => b.score - a.score)) {
    if (used + candidate.text.length > SNIPPET_BUDGET) {
      const remain = SNIPPET_BUDGET - used;
      if (remain > 200) {
        parts.push(candidate.text.slice(0, remain));
        used += remain;
      }
      break;
    }
    parts.push(candidate.text);
    used += candidate.text.length;
  }
  return { snippet: parts.join('\n\n'), matchedLines };
}

@Injectable()
export class SelectionGuideService {
  private readonly logger = new Logger(SelectionGuideService.name);

  constructor(private readonly pageIndexService: PageIndexService) {}

  isSelectionQuestion(question: string): boolean {
    return SELECTION_INTENT_PATTERN.test(question);
  }

  buildKeys(question: string): string[] {
    const keys = new Set<string>();
    for (const identifier of extractIdentifiers(question)) {
      keys.add(identifier.toLowerCase());
    }
    for (const token of queryTokens(question)) {
      const value: string = token.trim().toLowerCase();
      if (value.length < 2) continue;
      if (NOISE_TOKENS.includes(value)) continue;
      keys.add(value);
      const match = value.match(/^([a-z]{3,})\d+$/);
      if (match) keys.add(match[1]);
      if (keys.size >= MAX_KEYS) break;
    }
    return [...keys];
  }

  async search(question: string): Promise<SelectionGuideReference[]> {
    if (!this.isSelectionQuestion(question)) return [];
    const keys: string[] = this.buildKeys(question);
    const modelTokens: string[] = extractIdentifiers(question);
    const results: (SelectionGuideReference | null)[] = await Promise.all(
      SELECTION_GUIDES.map((guide: SelectionGuideSource) =>
        this.searchGuide(guide, keys, modelTokens),
      ),
    );
    return results.filter(
      (item: SelectionGuideReference | null): item is SelectionGuideReference => item !== null,
    );
  }

  private async searchGuide(
    guide: SelectionGuideSource,
    keys: string[],
    modelTokens: string[],
  ): Promise<SelectionGuideReference | null> {
    try {
      const indexed = await this.pageIndexService.getOrFetch(guide.url);
      if (!indexed || !indexed.page.text) return null;
      const picked = pickGuideSnippet(indexed.page.text, keys, modelTokens);
      if (picked.matchedLines === 0) return null;
      return {
        url: indexed.page.url,
        title: indexed.page.title || guide.label,
        snippet: picked.snippet,
        matchedLines: picked.matchedLines,
        fromCache: indexed.fromCache,
      };
    } catch (error) {
      this.logger.warn(
        `selection guide fetch failed: url=${guide.url} reason=${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return null;
    }
  }
}
