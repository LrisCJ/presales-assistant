import { Injectable, Logger } from '@nestjs/common';
import { JSDOM } from 'jsdom';

import { assertFetchableUrl } from './link-extractor';
import { WebReaderService } from './web-reader.service';

const FETCH_TIMEOUT_MS = 20000;
const MAX_HTML_BYTES = 5 * 1024 * 1024;
const MAX_TEXT_LENGTH = 15000;
const MIN_USEFUL_TEXT_LENGTH = 200;
const MAX_TITLE_LENGTH = 200;
const MAX_HINT_LENGTH = 120;

const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0 Safari/537.36';

const NOISE_SELECTOR = [
  'script',
  'style',
  'noscript',
  'svg',
  'iframe',
  'nav',
  'footer',
  'form',
  'aside',
  'button',
  '[role="navigation"]',
  '[aria-hidden="true"]',
].join(',');

const PRIORITY_PATTERN =
  /(part[\s_-]*list|packing[\s_-]*list|specification|specifications|spec\b|规格|清单|出货|包装|配件|参数|技术参数|part[\s_-]*number)/i;

const ERROR_PAGE_PATTERNS = [
  /page not found/i,
  /404 not found/i,
  /页面不存在/,
  /产品不存在/,
  /无法找到该页面/,
  /this page could not be found/i,
];

export interface WebPageContent {
  url: string;
  title: string;
  text: string;
  charCount: number;
}

interface PageBlock {
  text: string;
  priority: boolean;
  fromTable: boolean;
}

function normalizeLine(value: string | null | undefined): string {
  return (value ?? '').replace(/\s+/g, ' ').trim();
}

function limitBytes(text: string, maxBytes: number): string {
  if (text.length <= maxBytes) return text;
  return text.slice(0, maxBytes);
}

async function readHtmlLimited(response: Response): Promise<string | null> {
  const contentLength = Number(response.headers.get('content-length') ?? '0');
  if (Number.isFinite(contentLength) && contentLength > MAX_HTML_BYTES) {
    return null;
  }

  const body = response.body;
  if (!body) {
    return limitBytes(await response.text(), MAX_HTML_BYTES);
  }

  const reader = body.getReader();
  const decoder = new TextDecoder('utf-8');
  let received = 0;
  let html = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done || !value) break;
    received += value.byteLength;
    html += decoder.decode(value, { stream: true });
    if (received >= MAX_HTML_BYTES) {
      await reader.cancel();
      break;
    }
  }

  html += decoder.decode();
  return html;
}

function extractTitle(doc: Document, fallbackUrl: string): string {
  const ogTitle = doc.querySelector('meta[property="og:title"]')?.getAttribute('content');
  const heading = doc.querySelector('h1')?.textContent;
  const titleTag = doc.querySelector('title')?.textContent;

  const candidate =
    normalizeLine(ogTitle) || normalizeLine(heading) || normalizeLine(titleTag);
  if (candidate) return candidate.slice(0, MAX_TITLE_LENGTH);

  try {
    const parsed = new URL(fallbackUrl);
    return parsed.pathname === '/' ? parsed.hostname : `${parsed.hostname}${parsed.pathname}`;
  } catch {
    return fallbackUrl;
  }
}

/** 向上查找最近的标题兄弟节点，作为表格/段落的语义标签 */
function findPrecedingHeading(node: Element): string {
  let current: Element | null = node;
  for (let depth = 0; depth < 4 && current; depth += 1) {
    let sibling: Element | null = current.previousElementSibling;
    while (sibling) {
      const heading = sibling.matches('h1,h2,h3,h4,h5')
        ? sibling
        : sibling.querySelector('h1,h2,h3,h4,h5');
      const text = normalizeLine(heading?.textContent);
      if (text) return text.slice(0, MAX_TITLE_LENGTH);
      sibling = sibling.previousElementSibling;
    }
    current = current.parentElement;
  }
  return '';
}

/** 容器 id/class 提示，如 div#part-list 的 "part-list" 能命中清单关键字 */
function findContainerHint(node: Element): string {
  let current: Element | null = node.parentElement;
  for (let depth = 0; depth < 3 && current; depth += 1) {
    const hint = normalizeLine(`${current.id} ${current.getAttribute('class') ?? ''}`);
    if (hint) return hint.slice(0, MAX_HINT_LENGTH);
    current = current.parentElement;
  }
  return '';
}

function collectTableBlocks(doc: Document, seen: Set<string>): PageBlock[] {
  const blocks: PageBlock[] = [];
  const tables = Array.from(doc.querySelectorAll('table'));

  for (const table of tables) {
    const lines: string[] = [];

    for (const row of Array.from(table.querySelectorAll('tr'))) {
      const values = Array.from(row.querySelectorAll('th,td'))
        .map((cell: Element) => normalizeLine(cell.textContent))
        .filter((value: string) => value.length > 0);
      if (values.length === 0) continue;
      lines.push(values.join(' | '));
    }

    if (lines.length >= 2) {
      const label = findPrecedingHeading(table) || findContainerHint(table);
      const text = label ? `${label}\n${lines.join('\n')}` : lines.join('\n');
      if (!seen.has(text)) {
        seen.add(text);
        blocks.push({ text, priority: PRIORITY_PATTERN.test(text), fromTable: true });
      }
    }

    table.remove();
  }

  return blocks;
}

function collectTextBlocks(doc: Document, seen: Set<string>): PageBlock[] {
  const blocks: PageBlock[] = [];
  const nodes = Array.from(doc.querySelectorAll('h1,h2,h3,h4,p,li,dt,dd'));

  for (const node of nodes) {
    const text = normalizeLine(node.textContent);
    if (text.length < 4 || seen.has(text)) continue;
    seen.add(text);
    blocks.push({ text, priority: PRIORITY_PATTERN.test(text), fromTable: false });
  }

  return blocks;
}

function composeText(blocks: PageBlock[], title: string): string {
  const prioritized = blocks.filter((block: PageBlock) => block.priority);
  const restTables = blocks.filter(
    (block: PageBlock) => !block.priority && block.fromTable,
  );
  const restText = blocks.filter(
    (block: PageBlock) => !block.priority && !block.fromTable,
  );

  const parts: string[] = [`# ${title}`];

  if (prioritized.length > 0) {
    const content = prioritized.map((block: PageBlock) => block.text).join('\n\n');
    parts.push(`## 规格 / 清单\n\n${content}`);
  }

  const restBlocks = [...restTables, ...restText];
  if (restBlocks.length > 0) {
    parts.push(`## 正文\n\n${restBlocks.map((block: PageBlock) => block.text).join('\n')}`);
  }

  return parts.join('\n\n').slice(0, MAX_TEXT_LENGTH);
}

function looksLikeErrorPage(title: string, text: string): boolean {
  const sample = `${title}\n${text.slice(0, 500)}`;
  const hit = ERROR_PAGE_PATTERNS.some((pattern: RegExp) => pattern.test(sample));
  return hit && text.length < 3000;
}

@Injectable()
export class WebPageService {
  private readonly logger = new Logger(WebPageService.name);

  constructor(private readonly webReader: WebReaderService) {}

  /** 抓取链接正文与规格表；直连失败时回退到网页读取插件 */
  async read(rawUrl: string): Promise<WebPageContent> {
    const parsed = assertFetchableUrl(rawUrl);

    const direct = await this.fetchDirect(parsed.toString());
    if (direct) return direct;

    this.logger.warn(
      `direct fetch failed or too short, fallback to web reader plugin: ${parsed.toString()}`,
    );
    return this.readWithPlugin(parsed.toString());
  }

  private async fetchDirect(url: string): Promise<WebPageContent | null> {
    try {
      const response = await fetch(url, {
        redirect: 'follow',
        headers: {
          'User-Agent': USER_AGENT,
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
        },
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });

      if (!response.ok) {
        this.logger.warn(`fetch page http ${response.status}: ${url}`);
        return null;
      }

      assertFetchableUrl(response.url || url);

      const contentType = response.headers.get('content-type') ?? '';
      if (!contentType.includes('html') && !contentType.includes('text/plain')) {
        this.logger.warn(`unsupported content-type ${contentType}: ${url}`);
        return null;
      }

      const html = await readHtmlLimited(response);
      if (html === null) {
        this.logger.warn(`page html exceeds ${MAX_HTML_BYTES} bytes: ${url}`);
        return null;
      }

      const dom = new JSDOM(html, { url: response.url || url });
      const doc = dom.window.document;
      doc.querySelectorAll(NOISE_SELECTOR).forEach((node: Element) => node.remove());

      const title = extractTitle(doc, url);
      const seen = new Set<string>();
      const blocks = [
        ...collectTableBlocks(doc, seen),
        ...collectTextBlocks(doc, seen),
      ];
      const text = composeText(blocks, title);
      dom.window.close();

      if (text.length < MIN_USEFUL_TEXT_LENGTH || looksLikeErrorPage(title, text)) {
        this.logger.warn(`extracted text unusable (${text.length} chars): ${url}`);
        return null;
      }

      return { url, title, text, charCount: text.length };
    } catch (error) {
      this.logger.warn(
        `fetch page failed: ${url}`,
        error instanceof Error ? error.message : String(error),
      );
      return null;
    }
  }

  private async readWithPlugin(url: string): Promise<WebPageContent> {
    const result = await this.webReader.read(url);
    const text = result.text.trim();
    if (text.length < MIN_USEFUL_TEXT_LENGTH || looksLikeErrorPage(result.title, text)) {
      throw new Error(`无法读取该链接内容：${url}`);
    }

    return {
      url,
      title: result.title,
      text: text.slice(0, MAX_TEXT_LENGTH),
      charCount: text.length,
    };
  }
}
