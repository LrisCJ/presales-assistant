/** 售前知识卡片：官方资料核对后的结构化参数与映射，按问题意图与命中产品注入 */

import { normalizeMatchText } from '@shared/text-match';

export interface KnowledgeCardRow {
  id: string;
  category: string;
  title: string;
  keywords: string[];
  appliesTo: string[];
  content: string;
  priority: number;
}

export interface KnowledgeCardProductRef {
  sku: string;
  productName: string;
}

interface KnowledgeCategoryRule {
  category: string;
  pattern: RegExp;
}

const CATEGORY_INTENT_RULES: KnowledgeCategoryRule[] = [
  {
    category: 'power',
    pattern:
      /电源|供电|输出电压|输入电压|电流|适配器|充电器|dc\s*口|dc口|圆孔|插头|xt30|x30|功率|几伏|多少伏|几安/i,
  },
  {
    category: 'carrier_map',
    pattern:
      /载板|整机|同款|共用|同一个板|usb\s*口|usb口|m\.?2|mini-?pcie|40-?pin|排针|接口数量|扩展接口/i,
  },
  {
    category: 'series',
    pattern:
      /super|classic|industrial|robotics|mini|系列|区别|差异|哪个版本|maxn|19v|高性能模式/i,
  },
  {
    category: 'soc',
    pattern:
      /tops|算力|ai性能|can\s*fd|\bcan\b|pcie|csi|usb\s*3|带宽|核心数|架构|模组能力|soc/i,
  },
  {
    category: 'accessory',
    pattern:
      /ssd|nvme|固态|硬盘|wifi|wi-?fi|无线网卡|4g|lte|5g|通信模块|摄像头|camera|gmsl|tpm|配件|兼容/i,
  },
];

const MAX_CARDS = 3;
const MAX_CONTEXT_CHARS = 4500;
const MIN_SCORE = 2;

const scoreCard = (
  card: KnowledgeCardRow,
  questionText: string,
  productText: string,
): number => {
  let score = 0;
  const appliesHit: boolean = card.appliesTo.some((item: string) => {
    const token: string = normalizeMatchText(item);
    if (token.length === 0) return false;
    return questionText.includes(token) || productText.includes(token);
  });
  if (appliesHit) score += 5;

  // 问题里出现完整 SKU 时，带该 SKU 的卡片优先于泛类别卡片
  const exactHit: boolean = card.appliesTo.some((item: string) => {
    const token: string = normalizeMatchText(item);
    return /^\d{6,}$/.test(token) && questionText.includes(token);
  });
  if (exactHit) score += 4;

  let keywordHits = 0;
  card.keywords.forEach((item: string) => {
    const token: string = normalizeMatchText(item);
    if (token.length > 0 && questionText.includes(token)) keywordHits += 1;
  });
  score += Math.min(keywordHits, 3);

  const intentHit: boolean = CATEGORY_INTENT_RULES.some(
    (rule: KnowledgeCategoryRule) =>
      rule.category === card.category && rule.pattern.test(questionText),
  );
  if (intentHit) score += 2;

  return score;
};

export const rankKnowledgeCards = (
  cards: KnowledgeCardRow[],
  question: string,
  products: KnowledgeCardProductRef[],
): KnowledgeCardRow[] => {
  const questionText: string = normalizeMatchText(question);
  const productText: string = products
    .map((item: KnowledgeCardProductRef) =>
      normalizeMatchText(`${item.sku} ${item.productName}`),
    )
    .join(' ');

  return cards
    .map((card: KnowledgeCardRow) => ({
      card,
      score: scoreCard(card, questionText, productText),
    }))
    .filter((entry: { card: KnowledgeCardRow; score: number }) => entry.score >= MIN_SCORE)
    .sort(
      (
        left: { card: KnowledgeCardRow; score: number },
        right: { card: KnowledgeCardRow; score: number },
      ) => right.score - left.score || left.card.priority - right.card.priority,
    )
    .slice(0, MAX_CARDS)
    .filter(
      (entry: { card: KnowledgeCardRow; score: number }, index: number, list: Array<{ score: number }>) =>
        index === 0 || entry.score >= list[0].score * 0.7,
    )
    .map((entry: { card: KnowledgeCardRow; score: number }) => entry.card);
};

export const renderKnowledgeCards = (cards: KnowledgeCardRow[]): string => {
  if (cards.length === 0) return '';
  const parts: string[] = [
    '【售前知识卡片】（售前团队核对公开资料后整理，可直接作为回答依据；若与商详页最新原文冲突，以商详页为准）',
  ];
  let budget: number = MAX_CONTEXT_CHARS;
  cards.forEach((card: KnowledgeCardRow) => {
    const block: string = `## ${card.title}\n${card.content.trim()}`;
    if (block.length > budget) return;
    parts.push(block);
    budget -= block.length;
  });
  return parts.length > 1 ? parts.join('\n\n') : '';
};
