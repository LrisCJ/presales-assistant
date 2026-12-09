import type {
  ConsistencySourceType,
  DocCategory,
} from '@shared/api.interface';

/** 资料库 specs 的一行：`参数名：值`，无冒号的行不参与字段级比对 */
export interface SpecLine {
  param: string;
  value: string;
  raw: string;
}

export const normalizeText = (text: string): string =>
  text
    .toLowerCase()
    .replace(/(\d)\s*[x×]/g, '$1')
    .replace(/[^a-z0-9\u4e00-\u9fa5]+/g, '');

export const parseSpecLines = (specs: string | null): SpecLine[] => {
  if (!specs) return [];
  const lines: SpecLine[] = [];
  for (const rawLine of specs.split(/\r?\n/)) {
    const line: string = rawLine.trim();
    if (!line) continue;
    const cleaned: string = line.replace(/^[-•*]\s*/, '');
    const match: RegExpMatchArray | null = cleaned.match(
      /^([^：:]{1,60})[：:]\s*(.+)$/,
    );
    if (!match) continue;
    const param: string = match[1].trim();
    const value: string = match[2].trim();
    if (!param || !value) continue;
    lines.push({ param, value, raw: line });
  }
  return lines;
};

/** 两个值在归一化后互相包含即视为同一个值（容忍单位写法与前后缀差异） */
export const valuesMatch = (left: string, right: string): boolean => {
  const a: string = normalizeText(left);
  const b: string = normalizeText(right);
  if (!a || !b) return false;
  return a.includes(b) || b.includes(a);
};

/** 参数名对齐：归一化后相等或互相包含 */
export const paramsMatch = (left: string, right: string): boolean => {
  const a: string = normalizeText(left);
  const b: string = normalizeText(right);
  if (!a || !b) return false;
  if (a === b) return true;
  return a.length >= 3 && b.length >= 3 && (a.includes(b) || b.includes(a));
};

/** 把资料 specs 里某参数替换成新值；找不到该参数时追加一行 */
export const replaceSpecValue = (
  specs: string | null,
  param: string,
  value: string,
): string => {
  const lines: string[] = (specs ?? '').split(/\r?\n/);
  const target: string = normalizeText(param);
  let replaced = false;

  const next: string[] = lines.map((line: string) => {
    if (replaced) return line;
    const cleaned: string = line.trim().replace(/^[-•*]\s*/, '');
    const match: RegExpMatchArray | null = cleaned.match(/^([^：:]{1,60})[：:]/);
    if (!match) return line;
    if (normalizeText(match[1]) !== target) return line;
    replaced = true;
    return `${match[1].trim()}：${value}`;
  });

  if (!replaced) {
    const body: string = next.join('\n').trimEnd();
    return body ? `${body}\n${param}：${value}` : `${param}：${value}`;
  }
  return next.join('\n').trimEnd();
};

export const hasSpecParam = (
  specs: string | null,
  param: string,
  aliases: string[] = [],
): boolean => {
  const keys: string[] = [param, ...aliases];
  return parseSpecLines(specs).some((line: SpecLine) =>
    keys.some((key: string) => paramsMatch(line.param, key)),
  );
};

/** 写回资料时参数名不能带冒号，否则会被解析成值的一部分 */
export const sanitizeParamName = (param: string): string =>
  param.replace(/[：:]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 90);

/** 资料里是否已有表达同一信息的值（避免同义参数反复追加） */
export const hasSpecValue = (specs: string | null, value: string): boolean =>
  parseSpecLines(specs).some((line: SpecLine) =>
    valuesMatch(line.value, value),
  );

/** 商详页/参数对比表的一行，作为比对来源 */
export interface SourceRow {
  param: string;
  value: string;
  type: ConsistencySourceType;
  location: string;
  url: string | null;
}

export const renderSourceBlock = (
  title: string,
  rows: SourceRow[],
  limit: number,
): string => {
  if (rows.length === 0) return `${title}：无数据`;
  const lines: string[] = rows
    .slice(0, limit)
    .map((row: SourceRow) => `- [${row.type}] ${row.param}：${row.value}`);
  return `${title}（共 ${rows.length} 项）：\n${lines.join('\n')}`;
};

export const inferCategory = (
  productName: string,
  inMatrix: boolean,
): DocCategory => {
  if (inMatrix) return 'edge_ai';
  if (/jetson|recomputer|reserver|边缘|ai/i.test(productName)) return 'edge_ai';
  if (/sensor|sensecap|传感/i.test(productName)) return 'sensor';
  if (/arm|robot|机械臂/i.test(productName)) return 'robot';
  return 'other';
};
