import { assertFetchableUrl } from '../rag/link-extractor';

export const BROWSER_UA =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';

const FETCH_TIMEOUT_MS = 15000;
const MAX_HTML_CHARS = 3_000_000;

export interface PageFetchResult {
  ok: boolean;
  /** 0 表示请求未拿到响应（超时 / 网络错误） */
  status: number;
  finalUrl: string;
  html: string | null;
  failureReason: string | null;
}

/** 抓取商详页 / Wiki 页面 HTML；受 Cloudflare 保护的站点需要浏览器 UA */
export async function fetchPageHtml(rawUrl: string): Promise<PageFetchResult> {
  try {
    const url: URL = assertFetchableUrl(rawUrl);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    try {
      const response: Response = await fetch(url, {
        redirect: 'follow',
        signal: controller.signal,
        headers: {
          'user-agent': BROWSER_UA,
          accept: 'text/html,application/xhtml+xml',
          'accept-language': 'en-US,en;q=0.9,zh-CN;q=0.8',
        },
      });
      const finalUrl: string = response.url || rawUrl;
      if (!response.ok) {
        return {
          ok: false,
          status: response.status,
          finalUrl,
          html: null,
          failureReason: `HTTP ${response.status}`,
        };
      }
      assertFetchableUrl(finalUrl);
      const text: string = await response.text();
      return {
        ok: true,
        status: response.status,
        finalUrl,
        html: text.slice(0, MAX_HTML_CHARS),
        failureReason: null,
      };
    } finally {
      clearTimeout(timer);
    }
  } catch (error) {
    return {
      ok: false,
      status: 0,
      finalUrl: rawUrl,
      html: null,
      failureReason: error instanceof Error ? error.message : String(error),
    };
  }
}
