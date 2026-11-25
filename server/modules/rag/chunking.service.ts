import { Injectable } from '@nestjs/common';

import type { ChunkGranularity } from '@shared/api.interface';

import { renderTablesInline } from './text-segmenter';

export interface TextChunk {
  content: string;
  chunkIndex: number;
  sectionTitle: string | null;
  pageNumber: number | null;
  tokenCount: number;
  granularity: ChunkGranularity;
}

interface Section {
  title: string | null;
  body: string;
}

interface PackedUnit {
  content: string;
  sectionTitle: string | null;
}

/** 单个阅读单元上限：只有自然章节超过该长度时才在段落边界二次切分 */
const MAX_UNIT_SIZE = 8000;
/** 相邻章节聚合到该长度后停止，避免产生大量超短单元 */
const MIN_UNIT_SIZE = 1200;
const TABLE_SEPARATOR_CELL = /^:?-{2,}:?$/;
const MAX_TABLE_CELLS = 80;

@Injectable()
export class ChunkingService {
  /**
   * 以自然章节为最大单位：一个标题下的完整内容为一行，无标题时整篇为一行。
   * 只有超出 MAX_UNIT_SIZE 的章节才会沿自然段落边界继续切分。
   */
  chunk(text: string): TextChunk[] {
    const normalized = text.replace(/\r\n/g, '\n').trim();
    if (!normalized) return [];

    const sections = this.splitSections(normalized);
    const units = this.packSections(sections);
    const granularity: ChunkGranularity = sections.some(
      (section: Section) => section.title !== null,
    )
      ? 'section'
      : 'document';

    const chunks: TextChunk[] = [];
    for (const unit of units) {
      const content = this.cleanup(unit.content);
      if (!this.hasMeaningfulText(content)) continue;
      if (this.isTitleOnly(content)) continue;
      chunks.push({
        content,
        chunkIndex: chunks.length,
        sectionTitle: unit.sectionTitle,
        pageNumber: null,
        tokenCount: Math.ceil(content.length / 1.6),
        granularity,
      });
    }

    if (chunks.length === 0) {
      const content = normalized.slice(0, MAX_UNIT_SIZE);
      return [
        {
          content,
          chunkIndex: 0,
          sectionTitle: null,
          pageNumber: null,
          tokenCount: Math.ceil(content.length / 1.6),
          granularity: 'document',
        },
      ];
    }

    return chunks;
  }

  /** 去掉转换残留的空标题行与连续空行 */
  private cleanup(text: string): string {
    return text
      .split('\n')
      .filter((line: string) => !/^#{1,6}\s*$/.test(line))
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  private hasMeaningfulText(content: string): boolean {
    if (!content) return false;
    return content.replace(/[\s#*|>_\-]/g, '').length > 0;
  }

  /** 只有标题、没有正文的残片（常见于表格转换后的空标题）不单独成单元 */
  private isTitleOnly(content: string): boolean {
    const withoutHeadings = content
      .split('\n')
      .filter((line: string) => !/^#{1,6}\s+/.test(line))
      .join('\n')
      .replace(/[\s#*|>_\-]/g, '');
    return withoutHeadings.length === 0;
  }

  /** 按 markdown 标题切章节，标题行保留在章节正文首行 */
  private splitSections(text: string): Section[] {
    const sections: Section[] = [];
    let current: Section = { title: null, body: '' };

    for (const line of text.split('\n')) {
      const heading = /^(#{1,6})\s+(.+?)\s*$/.exec(line);
      if (heading) {
        if (current.body.trim()) sections.push(current);
        current = { title: heading[2].slice(0, 200), body: `${line}\n` };
        continue;
      }
      current.body += `${line}\n`;
    }

    if (current.body.trim()) sections.push(current);
    return sections;
  }

  /** 把相邻章节聚合到 MIN_UNIT_SIZE 以上，单个章节超过 MAX_UNIT_SIZE 时先沿段落切开 */
  private packSections(sections: Section[]): PackedUnit[] {
    const units: PackedUnit[] = [];
    let buffer: string[] = [];
    let bufferLength = 0;
    let bufferTitle: string | null = null;

    const flush = (): void => {
      if (buffer.length === 0) return;
      units.push({ content: buffer.join('\n\n'), sectionTitle: bufferTitle });
      buffer = [];
      bufferLength = 0;
      bufferTitle = null;
    };

    for (const section of sections) {
      const body = renderTablesInline(section.body).trim();
      if (!body) continue;

      for (const piece of this.splitOversized(body)) {
        if (!piece.trim()) continue;
        if (bufferTitle === null && section.title) bufferTitle = section.title;

        const nextLength =
          bufferLength === 0 ? piece.length : bufferLength + piece.length + 2;
        if (bufferLength > 0 && nextLength > MAX_UNIT_SIZE) flush();
        if (bufferTitle === null && section.title) bufferTitle = section.title;

        buffer.push(piece);
        bufferLength =
          bufferLength === 0 ? piece.length : bufferLength + piece.length + 2;

        if (bufferLength >= MIN_UNIT_SIZE) flush();
      }
    }

    flush();
    return units;
  }

  private splitOversized(text: string): string[] {
    if (text.length <= MAX_UNIT_SIZE) return [text];

    const paragraphs = this.splitParagraphs(text);
    const pieces: string[] = [];
    let buffer = '';

    for (const paragraph of paragraphs) {
      if (paragraph.length > MAX_UNIT_SIZE) {
        if (buffer) {
          pieces.push(buffer);
          buffer = '';
        }
        pieces.push(...this.splitLongParagraph(paragraph));
        continue;
      }

      const nextLength =
        buffer.length === 0 ? paragraph.length : buffer.length + paragraph.length + 2;
      if (buffer && nextLength > MAX_UNIT_SIZE) {
        pieces.push(buffer);
        buffer = paragraph;
        continue;
      }

      buffer = buffer ? `${buffer}\n\n${paragraph}` : paragraph;
    }

    if (buffer.trim()) pieces.push(buffer);
    return pieces;
  }

  /** 按空行切段，但不切断表格行之间的空行 */
  private splitParagraphs(text: string): string[] {
    const lines = text.split('\n');
    const paragraphs: string[] = [];
    let current: string[] = [];

    const flush = (): void => {
      const paragraph = current.join('\n').trim();
      if (paragraph) paragraphs.push(paragraph);
      current = [];
    };

    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      if (!line.trim()) {
        const previous = this.lastNonEmpty(current);
        const next = this.nextNonEmpty(lines, i + 1);
        const keepsTableTogether =
          previous !== null &&
          next !== null &&
          this.isTableRow(previous) &&
          this.isTableRow(next);
        if (keepsTableTogether) {
          current.push(line);
          continue;
        }
        flush();
        continue;
      }
      current.push(line);
    }

    flush();
    return paragraphs;
  }

  private lastNonEmpty(lines: string[]): string | null {
    for (let i = lines.length - 1; i >= 0; i -= 1) {
      if (lines[i].trim()) return lines[i];
    }
    return null;
  }

  private nextNonEmpty(lines: string[], from: number): string | null {
    for (let i = from; i < lines.length; i += 1) {
      if (lines[i].trim()) return lines[i];
    }
    return null;
  }

  private splitLongParagraph(paragraph: string): string[] {
    const sentences = paragraph.split(/(?<=[。！？.!?\n])\s*/);
    const pieces: string[] = [];
    let buffer = '';

    for (const sentence of sentences) {
      if (sentence.length > MAX_UNIT_SIZE) {
        if (buffer) {
          pieces.push(buffer);
          buffer = '';
        }
        for (let i = 0; i < sentence.length; i += MAX_UNIT_SIZE) {
          pieces.push(sentence.slice(i, i + MAX_UNIT_SIZE));
        }
        continue;
      }

      const nextLength =
        buffer.length === 0 ? sentence.length : buffer.length + sentence.length;
      if (buffer && nextLength > MAX_UNIT_SIZE) {
        pieces.push(buffer);
        buffer = sentence;
        continue;
      }

      buffer = `${buffer}${sentence}`;
    }

    if (buffer.trim()) pieces.push(buffer);
    return pieces;
  }

  /** 表格行判定：含至少一个分隔符且能切成 2 个以上非空单元格（兼容无首尾竖线的写法） */
  private isTableRow(line: string): boolean {
    const trimmed = line.trim();
    if (trimmed.length < 3 || trimmed.length > 2000) return false;
    if (!trimmed.includes('|')) return false;
    const cells = trimmed.split('|').filter((cell: string) => cell.trim().length > 0);
    return cells.length >= 2 && cells.length <= MAX_TABLE_CELLS;
  }
}
