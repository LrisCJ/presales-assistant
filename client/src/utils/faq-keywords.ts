const KEYWORD_PATTERN = /[A-Za-z][A-Za-z0-9._-]{2,}/g;
const MAX_SUGGESTIONS = 3;

/** 从问题中提取型号 / 英文词作为关键词初值，运营可再编辑 */
export function suggestKeywords(question: string): string {
  const matches = question.match(KEYWORD_PATTERN) ?? [];
  const unique: string[] = [];

  for (const match of matches) {
    const value = match.trim();
    const key = value.toLowerCase();
    if (unique.some((item: string) => item.toLowerCase() === key)) continue;
    unique.push(value);
    if (unique.length >= MAX_SUGGESTIONS) break;
  }

  return unique.join(',');
}
