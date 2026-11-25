import { BadRequestException } from '@nestjs/common';

const URL_PATTERN = /https?:\/\/[A-Za-z0-9._~:/?#[\]@!$&()+,;=%-]+/gi;
const TRAILING_PUNCTUATION = /[.,;:!?*、。，；：！？'"`」』】》]+$/;
const TRAILING_PAIRS = [
  { open: '(', close: ')' },
  { open: '[', close: ']' },
];
const MAX_URLS = 3;

function countChar(value: string, char: string): number {
  return value.split(char).length - 1;
}

/** 去掉 URL 尾部粘连的标点与未配对的右括号 */
function trimTrailing(raw: string): string {
  let url: string = raw.replace(TRAILING_PUNCTUATION, '');
  for (const pair of TRAILING_PAIRS) {
    while (
      url.endsWith(pair.close) &&
      countChar(url, pair.open) < countChar(url, pair.close)
    ) {
      url = url.slice(0, -1);
    }
  }
  return url;
}

/**
 * 从用户消息中提取 http/https 链接。
 * 只按 URL 合法 ASCII 字符贪婪匹配，遇到汉字、全角标点或空白即截断，
 * 因此「链接紧跟文字」「文字里夹链接」都能正确切出链接。
 */
export function extractUrls(text: string): string[] {
  const matches = text.match(URL_PATTERN) ?? [];
  const urls: string[] = [];
  const seen = new Set<string>();

  for (const raw of matches) {
    const trimmed = trimTrailing(raw);
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    urls.push(trimmed);
    if (urls.length >= MAX_URLS) break;
  }

  return urls;
}

const PRIVATE_HOST_PATTERNS = [
  /^localhost$/i,
  /^127\./,
  /^0\.0\.0\.0$/,
  /^10\./,
  /^192\.168\./,
  /^169\.254\./,
  /^172\.(1[6-9]|2\d|3[01])\./,
  /^\[?::1\]?$/,
  /\.local$/i,
  /\.internal$/i,
];

/** 校验链接可抓取：仅 http/https，且不指向内网地址 */
export function assertFetchableUrl(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new BadRequestException(`链接格式不正确：${rawUrl}`);
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new BadRequestException(`仅支持 http/https 链接：${rawUrl}`);
  }

  const hostname = parsed.hostname.toLowerCase();
  if (PRIVATE_HOST_PATTERNS.some((pattern: RegExp) => pattern.test(hostname))) {
    throw new BadRequestException(`不支持访问内网地址：${rawUrl}`);
  }

  if (!hostname.includes('.')) {
    throw new BadRequestException(`链接域名不完整：${rawUrl}`);
  }

  return parsed;
}
