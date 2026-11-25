const CJK_RUN = /[\u3400-\u4dbf\u4e00-\u9fff]+/g;
const LATIN_RUN = /[A-Za-z0-9_]+/g;
const CJK_CHAR = /[\u3400-\u4dbf\u4e00-\u9fff]/;

const STOP_WORDS = new Set([
  '的', '了', '在', '是', '我', '有', '和', '就', '不', '人', '都', '一', '上',
  '也', '很', '到', '说', '要', '去', '你', '会', '着', '没', '看', '好', '这',
  '那', '他', '她', '它', '们', '与', '及', '或', '但', '而', '则', '于', '对',
  '为', '以', '被', '把', '给', '向', '从', '跟', '同', '么', '呢', '吧', '啊',
  'the', 'a', 'an', 'is', 'are', 'was', 'were', 'be', 'been', 'and', 'or', 'but',
  'to', 'of', 'in', 'on', 'for', 'with', 'at', 'by', 'from', 'as', 'it', 'this',
  'that', 'what', 'how', 'why', 'who', 'when', 'where', 'can', 'could', 'would',
  'should', 'do', 'does', 'did', 'if', 'not', 'we', 'you', 'they', 'please',
]);

/** 中文按二元组切词，英文/数字按词切分，用于 PostgreSQL FTS simple 配置 */
function tokenize(text: string): string[] {
  const tokens: string[] = [];

  const cjkRuns = text.match(CJK_RUN) ?? [];
  for (const run of cjkRuns) {
    if (run.length === 1) {
      tokens.push(run);
      continue;
    }
    for (let i = 0; i + 1 < run.length; i += 1) {
      tokens.push(run.slice(i, i + 2));
    }
  }

  const latinRuns = text.match(LATIN_RUN) ?? [];
  for (const run of latinRuns) {
    if (run.length >= 2) {
      tokens.push(run.toLowerCase());
    }
  }

  return tokens;
}

/** 建立索引时写入的 content_seg 文本 */
export function segmentForIndex(text: string): string {
  if (!text.trim()) return '';
  return tokenize(text).join(' ');
}

const TABLE_SEPARATOR_CELL = /^:?-{2,}:?$/;
const TABLE_MAX_CELLS = 80;

function isTableRow(line: string): boolean {
  const trimmed = line.trim();
  if (trimmed.length < 3 || !trimmed.includes('|')) return false;
  const cells = trimmed.split('|').filter((cell: string) => cell.trim().length > 0);
  return cells.length >= 2 && cells.length <= TABLE_MAX_CELLS;
}

function parseCells(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  return trimmed.split('|').map((cell: string) => cell.trim());
}

function renderKeyValuesFromRows(lines: string[]): string {
  const rows = lines.map((line: string) => parseCells(line));
  const separatorIndex = rows.findIndex(
    (row: string[], index: number) =>
      index >= 1 &&
      row.length > 0 &&
      row.every((cell: string) => TABLE_SEPARATOR_CELL.test(cell)),
  );
  const header = separatorIndex > 0 ? rows[separatorIndex - 1] : rows[0];
  const dataRows = separatorIndex > 0 ? rows.slice(separatorIndex + 1) : rows.slice(1);
  const rendered: string[] = [];

  for (const row of dataRows) {
    const parts: string[] = [];
    const size = Math.min(row.length, header.length);
    for (let i = 0; i < size; i += 1) {
      const value = row[i];
      if (!value || value === '-') continue;
      const key = header[i];
      if (!key) continue;
      parts.push(`${key}：${value}`);
    }
    if (parts.length > 0) rendered.push(parts.join(' '));
  }

  return rendered.join('\n');
}

/** 把文本里的表格渲染成「表头：值」逐行文本（仅表格部分） */
export function renderTableKeyValues(text: string): string {
  const blocks: string[][] = [];
  let current: string[] = [];

  const flush = (): void => {
    if (current.length > 0) blocks.push(current);
    current = [];
  };

  for (const line of text.split('\n')) {
    if (isTableRow(line)) {
      current.push(line);
      continue;
    }
    if (!line.trim() && current.length > 0) continue;
    flush();
  }
  flush();

  return blocks.map((block: string[]) => renderKeyValuesFromRows(block)).join('\n');
}

/**
 * 把正文里的表格就地替换为键值化文本：章节仍然完整（不拆块），
 * 但每行自带字段名，模型和检索都无需依赖表头是否被切走。
 */
export function renderTablesInline(text: string): string {
  const output: string[] = [];
  let tableLines: string[] = [];

  const flushTable = (): void => {
    if (tableLines.length === 0) return;
    const rendered = renderKeyValuesFromRows(tableLines);
    output.push(rendered.length > 0 ? rendered : tableLines.join('\n'));
    tableLines = [];
  };

  for (const line of text.split('\n')) {
    if (isTableRow(line)) {
      tableLines.push(line);
      continue;
    }
    if (!line.trim() && tableLines.length > 0) continue;
    flushTable();
    output.push(line);
  }
  flushTable();

  return output.join('\n');
}

/** 索引文本：原文分词 + 表格键值化，让整章存储仍能命中「字段名：值」 */
export function buildIndexText(content: string): string {
  const base = segmentForIndex(content);
  const table = segmentForIndex(renderTableKeyValues(content));
  return table ? `${base} ${table}` : base;
}

/** 问题分词：去重、去停用词、限量 */
export function queryTokens(question: string): string[] {
  if (!question.trim()) return [];

  const unique: string[] = [];
  const seen = new Set<string>();

  for (const token of tokenize(question)) {
    if (seen.has(token)) continue;
    if (STOP_WORDS.has(token)) continue;
    if (token.length < 2 && !CJK_CHAR.test(token)) continue;
    seen.add(token);
    unique.push(token);
    if (unique.length >= 24) break;
  }

  return unique;
}

/**
 * 同义词组：组内任一词出现在问题里时，其他写法也参与检索。
 * 用于弥合「用户口语 ↔ 速查表字段名 / 规格写法」的差异，如 网口 ↔ RJ45/GbE。
 */
const SYNONYM_GROUPS: string[][] = [
  ['网口', '网口数量', '网口详情', '以太网', 'rj45', 'ethernet', 'gbe', 'lan'],
  ['4g', 'lte', '4g模块', '蜂窝'],
  ['5g', 'rm520n'],
  ['wifi', 'wi-fi', 'bluetooth'],
  ['摄像头', 'camera', 'csi', 'mipi'],
  ['载板', '整机', '模组'],
  ['开发板', '套件', 'kit'],
  ['算力', 'tops'],
  ['接口', '端口'],
];

export interface QueryTerm {
  token: string;
  variants: string[];
}

/** 问题词 → 同义变体，供召回与覆盖率计算共用 */
export function buildQueryTerms(question: string): QueryTerm[] {
  return queryTokens(question).map((token: string): QueryTerm => {
    const group = SYNONYM_GROUPS.find((candidate: string[]) =>
      candidate.some((synonym: string) => token === synonym || token.includes(synonym)),
    );
    if (!group) return { token, variants: [token] };
    return { token, variants: Array.from(new Set<string>([token, ...group])) };
  });
}

const FTS_TERM_LIMIT = 48;

/** 把用户问题（含同义扩展）转成 OR 连接的 tsquery 表达式；无法构造时返回空串 */
export function buildTsQuery(question: string): string {
  const words: string[] = [];
  const seen = new Set<string>();

  for (const term of buildQueryTerms(question)) {
    for (const variant of term.variants) {
      for (const piece of tokenize(variant)) {
        if (seen.has(piece)) continue;
        seen.add(piece);
        words.push(piece);
        if (words.length >= FTS_TERM_LIMIT) return words.join(' | ');
      }
    }
  }

  return words.join(' | ');
}

const IDENTIFIER_PATTERNS = [
  /\b[A-Za-z]{1,4}\d{3,5}(?:[-_][A-Za-z0-9]{1,6})?\b/g,
  /\bp-\d{3,5}\b/gi,
  /\bsku[_ ]?\d{5,12}\b/gi,
  /\b\d{9,12}\b/g,
];

/** 提取型号 / SKU 类强标识符（如 R1125、J4012、p-6537、110110145） */
export function extractIdentifiers(question: string): string[] {
  const found: string[] = [];
  const seen = new Set<string>();

  for (const pattern of IDENTIFIER_PATTERNS) {
    const matches = question.match(pattern) ?? [];
    for (const match of matches) {
      const value = match.trim();
      if (value.length < 3) continue;
      const key = value.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      found.push(value);
      if (found.length >= 3) return found;
    }
  }

  return found;
}
