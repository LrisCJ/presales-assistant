const MATCH_NOISE_PATTERN = /[\s\-_/\\()[\]（）·,，.。]/g;

/** 客户常见简写与错字，归一化后再做匹配：X30 即 XT30 */
const MATCH_ALIASES: Array<{ pattern: RegExp; replacement: string }> = [
  { pattern: /(?<![a-z0-9])x30(?![0-9])/gi, replacement: 'xt30' },
];

/** 型号与参数搜索统一口径：忽略大小写、空格、连字符与括号，WiFi 能命中 Wi-Fi/BT */
export const normalizeMatchText = (value: string): string => {
  let normalized: string = value;
  MATCH_ALIASES.forEach((rule: { pattern: RegExp; replacement: string }) => {
    normalized = normalized.replace(rule.pattern, rule.replacement);
  });
  return normalized.toLowerCase().replace(MATCH_NOISE_PATTERN, '');
};
