import { Injectable } from '@nestjs/common';

import type { SourceConflict } from '@shared/api.interface';

/** 参与冲突检测的来源：label 形如「[资料1] 文档名」 */
export interface ConflictSource {
  label: string;
  content: string;
  /** 所属材料 ID：同一份材料的多个章节不算来源冲突 */
  materialId?: string;
}

/** 最多返回的冲突字段条数 */
const MAX_CONFLICTS = 5;
const MIN_FIELD_LENGTH = 2;
const MAX_FIELD_LENGTH = 20;
const MAX_VALUE_LENGTH = 40;
/** 视为「没有值」的占位写法 */
const EMPTY_VALUES = new Set(['-', '—', '/', '无', '暂无', 'n/a', 'na', 'null', 'none']);

/**
 * 型号 / SKU 形态：R1125、J4011、J3011B、R2135-12。
 * 产品线前缀（Mini / Super / Robotics 等）一并捕获：速查表里 Mini J3011 与 Super J3011
 * 是不同产品，不能当成同一实体比较规格。
 */
const MODEL_PATTERN = new RegExp(
  '(?:(Mini|Super|Robotics|Rugged|Classic|Industrial)\\s+)?' +
    '\\b([A-Za-z]{1,4}\\d{3,5}[A-Za-z]?(?:-\\d{1,3})?)\\b',
  'giu',
);

/**
 * 叙述性小节标题（结论、问题描述等）天然逐条不同，不是产品规格，不参与冲突判定。
 * 否则 FAQ 材料里的「结论或后续状态：Closed」会被当成同一字段的多个不同值。
 */
const NON_SPEC_FIELD_KEYWORDS = [
  '结论',
  '后续状态',
  '问题描述',
  '官方解决方案',
  '回复要点',
  '涉及产品',
  '系统环境',
  '来源工单',
  '统计',
  '部分',
  '步骤',
  '阶段',
];

/**
 * front matter / 文档元数据字段：跨文档天然不同（每篇 title、date 都不一样），
 * 不是产品规格，必须精确匹配排除，不能参与冲突判定。
 */
const NON_SPEC_FIELDS = new Set([
  'title',
  'name',
  'id',
  'slug',
  'date',
  'author',
  'createdat',
  'updatedat',
  'description',
  'sku',
  'version',
  'tags',
  'categories',
  'permalink',
  'layout',
  'sidebar',
  'weight',
  'draft',
  'url',
  'path',
  'aliases',
  'lastmod',
  'image',
  '型号',
  '产品型号',
  '产品名称',
  '文档名称',
  '来源',
  '链接',
  '作者',
  '日期',
  '更新日期',
  '发布日期',
  '标签',
]);

/**
 * 规格字段词表：速查表/规格行把多个字段写在同一行（「型号：X 4G支持：不支持 网口数量：1」），
 * 按词表定位字段起点逐步切分，避免自由文本被误切成字段。
 */
const SPEC_FIELD_NAMES = [
  'AI 性能',
  'AI性能',
  '算力',
  'TOPS',
  'GPU',
  'CPU',
  '显存',
  '内存',
  '存储',
  '网口数量',
  '网口详情',
  '以太网',
  'RJ45',
  'USB 口数量',
  'USB口数量',
  'USB 详情',
  'USB详情',
  'USB',
  'HDMI',
  'CSI',
  'M.2',
  '功耗',
  '供电',
  '输入电压',
  '尺寸',
  '重量',
  '带宽',
  '分辨率',
  '帧率',
  '可接入摄像头数',
  '摄像头',
  '4G 支持',
  '4G支持',
  '5G 支持',
  '5G支持',
  'WiFi',
  '蓝牙',
  'SIM 支持',
  'SIM支持',
  'CAN',
  'RS232',
  'RS485',
  'GPIO',
  'PoE',
  'JetPack',
  '固件版本',
  '系统版本',
  '工作温度',
  '产品类型',
  '扩展槽',
  '槽位',
];

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
}

/** 长词优先，避免「USB」抢先匹配「USB 口数量」 */
const FIELD_NAME_ALT = [...SPEC_FIELD_NAMES]
  .sort((left: string, right: string) => right.length - left.length)
  .map(escapeRegExp)
  .join('|');

const FIELD_POSITION_RE = new RegExp(`(${FIELD_NAME_ALT})\\s*[:：]`, 'giu');

interface ParsedField {
  field: string;
  value: string;
}

/** 按词表在行内切出多个「字段：值」，值截止到下一个字段起点 */
function parseInlineFields(line: string): ParsedField[] {
  const positions: RegExpExecArray[] = Array.from(
    line.matchAll(FIELD_POSITION_RE),
  );
  if (positions.length === 0) return [];

  const fields: ParsedField[] = [];
  positions.forEach((match: RegExpExecArray, index: number) => {
    const start: number = (match.index ?? 0) + match[0].length;
    const end: number =
      index + 1 < positions.length
        ? positions[index + 1].index ?? line.length
        : line.length;
    const value: string = cleanCell(line.slice(start, end))
      .replace(/[|｜;；,，、]+$/u, '')
      .trim();
    if (!value) return;
    fields.push({ field: match[1], value });
  });
  return fields;
}

/** 优先按词表切分；词表未命中时回退整行单字段解析，保留长尾字段能力 */
function parseLineFields(line: string): ParsedField[] {
  const inline: ParsedField[] = parseInlineFields(line);
  if (inline.length > 0) return inline;
  const single = parseFieldLine(line);
  return single ? [single] : [];
}

function isNonSpecField(fieldKey: string): boolean {
  if (NON_SPEC_FIELDS.has(fieldKey)) return true;
  return NON_SPEC_FIELD_KEYWORDS.some((keyword: string) =>
    fieldKey.includes(keyword),
  );
}

function extractModels(text: string): Set<string> {
  const models = new Set<string>();
  const pattern = new RegExp(MODEL_PATTERN.source, MODEL_PATTERN.flags);
  let match: RegExpExecArray | null = pattern.exec(text);
  while (match !== null) {
    const line: string = (match[1] ?? '').toUpperCase();
    const model: string = match[2].toUpperCase();
    models.add(line ? `${line}:${model}` : model);
    match = pattern.exec(text);
  }
  return models;
}

/** 同一份材料内部的多个值（速查表不同产品线行）不算来源冲突，必须跨文档才判定 */
function isDifferentDocument(left: FieldValueEntry, right: FieldValueEntry): boolean {
  if (left.label === right.label) return false;
  if (left.materialIds.size === 0 || right.materialIds.size === 0) return true;
  for (const materialId of left.materialIds) {
    if (right.materialIds.has(materialId)) return false;
  }
  return true;
}

/**
 * 两个值只有在型号上下文重叠、或至少一方没有型号信息时才可能属于同一实体。
 * 不同型号各自的同名字段（网口数量、算力）是产品差异，不是来源冲突。
 */
function isSameModelScope(left: Set<string>, right: Set<string>): boolean {
  if (left.size === 0 && right.size === 0) return true;
  // 一方有型号锚点、另一方没有时无法确认是同一实体，按不冲突处理（宁可漏报不误报）
  if (left.size === 0 || right.size === 0) return false;
  for (const model of left) {
    if (right.has(model)) return true;
  }
  return false;
}

interface FieldValueEntry {
  label: string;
  value: string;
  /** 该值所在文本出现的型号标识，用于区分「不同型号各自的规格」与「同型号的真实冲突」 */
  models: Set<string>;
  /** 该值出现过的材料 ID，用于排除同文档内部差异 */
  materialIds: Set<string>;
}

interface FieldBucket {
  field: string;
  values: Map<string, FieldValueEntry>;
}

/** 字段名归一时去掉空白与标点，避免「网口数量：」与「网口数量」被当成两个字段 */
function normalizeField(field: string): string {
  return field.replace(/[\s\p{P}\p{S}]/gu, '').toLowerCase();
}

function cleanCell(cell: string): string {
  return cell.replace(/[\s\u3000]+/g, ' ').trim();
}

function isUsableValue(value: string): boolean {
  const trimmed = cleanCell(value);
  if (!trimmed || trimmed.length > MAX_VALUE_LENGTH) return false;
  const normalized = trimmed.toLowerCase();
  if (EMPTY_VALUES.has(normalized)) return false;
  if (/^[-—–_/]+$/u.test(normalized)) return false;
  return true;
}

/**
 * 从一行文本抽取「字段：值」：
 * 兼容「字段：值」「字段:值」「｜字段｜值｜」三种写法，其他形态返回 null。
 */
function parseFieldLine(line: string): { field: string; value: string } | null {
  const trimmed = line.trim();
  if (!trimmed) return null;
  // markdown 标题（## 第 1 部分：xxx）是结构标记，不是「字段：值」
  if (trimmed.startsWith('#')) return null;

  if (trimmed.includes('|') || trimmed.includes('｜')) {
    const cells = trimmed
      .split(/[|｜]/u)
      .map((cell: string) => cleanCell(cell))
      .filter((cell: string) => cell.length > 0);
    if (cells.length !== 2) return null;
    return { field: cells[0], value: cells[1] };
  }

  const match = /^([^:：]{1,40})[:：](.+)$/u.exec(trimmed);
  if (!match) return null;
  return { field: cleanCell(match[1]), value: cleanCell(match[2]) };
}

/**
 * 从多份资料正文里找出「同一字段在不同来源给出不同值」的情况，
 * 供 prompt 显式列出冲突并把置信度降级。纯函数式，无 IO。
 */
@Injectable()
export class ConflictDetectorService {
  detect(sources: ConflictSource[]): SourceConflict[] {
    const buckets = new Map<string, FieldBucket>();

    for (const source of sources) {
      if (!source.content) continue;
      const materialId: string | undefined = source.materialId;
      let currentModels: Set<string> = new Set<string>();
      const lines = source.content.split(/\r?\n/u);
      for (const line of lines) {
        const lineModels: Set<string> = extractModels(line);
        if (lineModels.size > 0) currentModels = lineModels;

        const parsedFields: ParsedField[] = parseLineFields(line);
        for (const parsed of parsedFields) {
          const fieldKey = normalizeField(parsed.field);
          if (fieldKey.length < MIN_FIELD_LENGTH || fieldKey.length > MAX_FIELD_LENGTH) continue;
          if (isNonSpecField(fieldKey)) continue;
          if (!isUsableValue(parsed.value)) continue;

          const bucket: FieldBucket = buckets.get(fieldKey) ?? {
            field: parsed.field,
            values: new Map<string, FieldValueEntry>(),
          };
          buckets.set(fieldKey, bucket);

          const valueKey = cleanCell(parsed.value).toLowerCase();
          const existing = bucket.values.get(valueKey);
          if (!existing) {
            bucket.values.set(valueKey, {
              label: source.label,
              value: parsed.value,
              models: new Set<string>(currentModels),
              materialIds: materialId
                ? new Set<string>([materialId])
                : new Set<string>(),
            });
          } else {
            currentModels.forEach((model: string) => {
              existing.models.add(model);
            });
            if (materialId) existing.materialIds.add(materialId);
          }
        }
      }
    }

    const conflicts: SourceConflict[] = [];
    for (const bucket of buckets.values()) {
      if (bucket.values.size < 2) continue;
      const entries: FieldValueEntry[] = Array.from(bucket.values.values());
      const hasRealConflict = entries.some(
        (entry: FieldValueEntry, index: number) =>
          entries
            .slice(index + 1)
            .some(
              (other: FieldValueEntry) =>
                isDifferentDocument(entry, other) &&
                isSameModelScope(entry.models, other.models),
            ),
      );
      if (!hasRealConflict) continue;

      conflicts.push({
        field: bucket.field,
        values: entries.map((entry: FieldValueEntry) => ({
          label: entry.label,
          value: entry.value,
        })),
      });
      if (conflicts.length >= MAX_CONFLICTS) break;
    }

    return conflicts;
  }
}
