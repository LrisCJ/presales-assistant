import {
  CUSTOM_CATEGORIES,
  CUSTOM_ITEM_TYPES,
  type CustomAccessoryDraft,
  type CustomCategory,
  type CustomItemType,
} from '@shared/api.interface';

/**
 * 抽取提示词：只取「可选配 / 另购 / 定制」相关条目，随机标配留给箱内清单。
 */
export const EXTRACT_SYSTEM_PROMPT = [
  '你是 Seeed Jetson 产品线的售前资料结构化助手。',
  '任务：从给定的 wiki 页面或用户手册文本中，抽取「可选配外设、另购配件、定制选项」。',
  '严格只输出 JSON，不要写解释文字，不要用 Markdown 代码块。',
  '输出结构：{"items":[{"name":"配件名","sku":"商品编号或空字符串","productUrl":"商品链接或空字符串",',
  '"itemType":"optional|custom|alternative|included","category":"wifi|cellular|storage|camera|io|power|cooling|other",',
  '"interfaceNote":"接口或插槽，如 M.2 Key M 2280","specNote":"关键规格，如 4G LTE Cat4 频段","applicableNote":"适用条件或限制"}]}',
  '规则：',
  '1. 只抽取文本中明确出现的配件；没有出现的信息写空字符串，禁止推测 SKU 或链接。',
  '2. itemType：可选配/可选配件/另购 → optional；定制/客制 → custom；替代/替换 → alternative；随机附带 → included。',
  '3. 主机本身（reComputer 整机、载板、模组）不算配件，不要输出。',
  '4. 配件名保留原文语言与型号，不要翻译、不要改写。',
  '5. 没有找到任何配件时输出 {"items":[]}。',
].join('\n');

const ITEM_TYPE_ALIASES: Record<string, CustomItemType> = {
  optional: 'optional',
  included: 'included',
  custom: 'custom',
  alternative: 'alternative',
  可选配: 'optional',
  选配: 'optional',
  标配: 'included',
  随机标配: 'included',
  定制: 'custom',
  客制: 'custom',
  替代: 'alternative',
};

const CATEGORY_ALIASES: Record<string, CustomCategory> = {
  wifi: 'wifi',
  'wi-fi': 'wifi',
  wireless: 'wifi',
  cellular: 'cellular',
  '4g': 'cellular',
  '5g': 'cellular',
  lte: 'cellular',
  storage: 'storage',
  ssd: 'storage',
  camera: 'camera',
  csi: 'camera',
  gmsl: 'camera',
  io: 'io',
  interface: 'io',
  power: 'power',
  adapter: 'power',
  cooling: 'cooling',
  fan: 'cooling',
  其它: 'other',
  other: 'other',
};

const trimText = (value: string, max: number): string =>
  value.length > max ? value.slice(0, max) : value;

const asText = (value: unknown, max: number): string | null => {
  if (typeof value !== 'string') return null;
  const text = value.replace(/\s+/g, ' ').trim();
  return text ? trimText(text, max) : null;
};

const asUrl = (value: unknown): string | null => {
  if (typeof value !== 'string') return null;
  const text = value.trim();
  return /^https?:\/\//i.test(text) ? text : null;
};

const pickEnum = <T extends string>(
  value: unknown,
  allowed: readonly T[],
  aliases: Record<string, T>,
  fallback: T,
): T => {
  if (typeof value !== 'string') return fallback;
  const key = value.trim().toLowerCase();
  if ((allowed as readonly string[]).includes(key)) return key as T;
  return aliases[key] ?? fallback;
};

/** 从产品名里取型号 token，如 reComputer Super J4012 → J4012 */
export const extractModelToken = (name: string | null | undefined): string | null => {
  if (!name) return null;
  const match = /(?<![A-Z0-9])(?:reComputer\s+)?([JARX]\d{3,4}[A-Za-z]?)(?![A-Z0-9])/i.exec(
    name,
  );
  return match ? match[1].toUpperCase() : null;
};

export const inferCategoryFromText = (text: string): CustomCategory => {
  const lower = text.toLowerCase();
  if (/wi-?fi|wlan|wireless/.test(lower)) return 'wifi';
  if (/4g|5g|lte|cellular|modem|sim/.test(lower)) return 'cellular';
  if (/ssd|nvme|storage|硬盘|存储/.test(lower)) return 'storage';
  if (/camera|csi|gmsl|摄像头/.test(lower)) return 'camera';
  if (/rs-?485|rs-?232|can\b|usb|ethernet|rj45|接口|扩展/.test(lower)) return 'io';
  if (/adapter|power|voltage|适配器|供电|dc\s?5525|xt30/.test(lower)) return 'power';
  if (/fan|heatsink|cooling|散热|风扇/.test(lower)) return 'cooling';
  return 'other';
};

/** 从 AI 返回文本中提取配件数组，按业务白名单归一化 */
export const parseExtractedItems = (text: string): CustomAccessoryDraft[] => {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) return [];

  let parsed: unknown;
  try {
    parsed = JSON.parse(text.slice(start, end + 1));
  } catch {
    return [];
  }

  if (typeof parsed !== 'object' || parsed === null) return [];
  const rawItems = (parsed as { items?: unknown }).items;
  if (!Array.isArray(rawItems)) return [];

  const items: CustomAccessoryDraft[] = [];
  for (const raw of rawItems) {
    if (typeof raw !== 'object' || raw === null) continue;
    const record = raw as Record<string, unknown>;
    const name = asText(record.name, 200);
    if (!name) continue;

    const specNote = asText(record.specNote, 600);
    const interfaceNote = asText(record.interfaceNote, 200);
    const hint = [name, specNote ?? '', interfaceNote ?? ''].join(' ');
    const category = pickEnum<CustomCategory>(
      record.category,
      CUSTOM_CATEGORIES,
      CATEGORY_ALIASES,
      inferCategoryFromText(hint),
    );
    const itemType = pickEnum<CustomItemType>(
      record.itemType,
      CUSTOM_ITEM_TYPES,
      ITEM_TYPE_ALIASES,
      'optional',
    );

    items.push({
      name,
      sku: asText(record.sku, 32),
      productUrl: asUrl(record.productUrl),
      itemType,
      category,
      interfaceNote,
      specNote,
      applicableNote: asText(record.applicableNote, 400),
    });
    if (items.length >= 30) break;
  }

  const seen = new Set<string>();
  return items.filter((item: CustomAccessoryDraft) => {
    const key = `${item.name}::${item.sku ?? ''}`.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};
