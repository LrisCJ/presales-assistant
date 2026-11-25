import { Injectable, Logger } from '@nestjs/common';

export type SearchProvider = 'tavily' | 'bing' | 'exa';

export interface WebSearchResultItem {
  title: string;
  url: string;
  snippet: string;
}

export interface WebSearchOutcome {
  provider: SearchProvider;
  results: WebSearchResultItem[];
}

interface RawSearchItem {
  title: string;
  url: string;
  snippet: string;
}

interface TavilyResponse {
  results?: Array<{ title?: string; url?: string; content?: string }>;
}

interface BingResponse {
  webPages?: { value?: Array<{ name?: string; url?: string; snippet?: string }> };
}

interface ExaResponse {
  results?: Array<{ title?: string; url?: string; text?: string }>;
}

const PROVIDER_ORDER: SearchProvider[] = ['tavily', 'bing', 'exa'];
const PROVIDER_ENV_KEYS: Record<SearchProvider, string> = {
  tavily: 'TAVILY_API_KEY',
  bing: 'BING_SEARCH_API_KEY',
  exa: 'EXA_API_KEY',
};
const DEFAULT_MAX_RESULTS = 5;
const MAX_RESULTS_LIMIT = 10;
const DEFAULT_TIMEOUT_MS = 8000;
const MIN_TIMEOUT_MS = 1000;
const MAX_TIMEOUT_MS = 20000;
const MAX_SNIPPET_CHARS = 2000;
const MAX_RESULTS_PER_DOMAIN = 2;
const REQUEST_UA = 'Mozilla/5.0 (compatible; PresalesAssistant/1.0)';

@Injectable()
export class WebSearchService {
  private readonly logger = new Logger(WebSearchService.name);

  isEnabled(): boolean {
    return (process.env.WEB_SEARCH_ENABLED ?? '').trim().toLowerCase() !== 'false';
  }

  isConfigured(): boolean {
    return this.isEnabled() && this.configuredProviders().length > 0;
  }

  /** 依次尝试已配置的搜索服务；全部失败或空结果时返回 null，由调用方降级为仅知识库回答 */
  async search(question: string): Promise<WebSearchOutcome | null> {
    const providers = this.configuredProviders();
    if (!this.isEnabled() || providers.length === 0) return null;

    const limit = this.maxResults();
    for (const provider of providers) {
      try {
        const raw = await this.request(provider, question, limit);
        const results = this.normalize(raw, limit);
        if (results.length > 0) return { provider, results };
        this.logger.warn(`web search empty result: provider=${provider}`);
      } catch (error) {
        this.logger.warn(
          `web search failed: provider=${provider}`,
          error instanceof Error ? error.message : String(error),
        );
      }
    }
    return null;
  }

  private configuredProviders(): SearchProvider[] {
    const forced = (process.env.WEB_SEARCH_PROVIDER ?? '').trim().toLowerCase();
    if (forced) {
      const provider = PROVIDER_ORDER.find((item: SearchProvider) => item === forced);
      return provider && this.apiKey(provider) ? [provider] : [];
    }
    return PROVIDER_ORDER.filter((provider: SearchProvider) => Boolean(this.apiKey(provider)));
  }

  private apiKey(provider: SearchProvider): string {
    return (process.env[PROVIDER_ENV_KEYS[provider]] ?? '').trim();
  }

  private maxResults(): number {
    const value = Number(process.env.WEB_SEARCH_MAX_RESULTS ?? '');
    if (!Number.isFinite(value) || value < 1) return DEFAULT_MAX_RESULTS;
    return Math.min(Math.floor(value), MAX_RESULTS_LIMIT);
  }

  private timeoutMs(): number {
    const value = Number(process.env.WEB_SEARCH_TIMEOUT_MS ?? '');
    if (!Number.isFinite(value) || value < MIN_TIMEOUT_MS) return DEFAULT_TIMEOUT_MS;
    return Math.min(Math.floor(value), MAX_TIMEOUT_MS);
  }

  private async request(
    provider: SearchProvider,
    question: string,
    limit: number,
  ): Promise<RawSearchItem[]> {
    if (provider === 'tavily') return this.requestTavily(question, limit);
    if (provider === 'bing') return this.requestBing(question, limit);
    return this.requestExa(question, limit);
  }

  private async requestTavily(question: string, limit: number): Promise<RawSearchItem[]> {
    const response = await fetch('https://api.tavily.com/search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        api_key: this.apiKey('tavily'),
        query: question,
        max_results: limit,
        search_depth: 'basic',
        include_answer: false,
      }),
      signal: AbortSignal.timeout(this.timeoutMs()),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);

    const data = (await response.json()) as TavilyResponse;
    return (data.results ?? []).map((item) => ({
      title: item.title ?? '',
      url: item.url ?? '',
      snippet: item.content ?? '',
    }));
  }

  private async requestBing(question: string, limit: number): Promise<RawSearchItem[]> {
    const url = new URL('https://api.bing.microsoft.com/v7.0/search');
    url.searchParams.set('q', question);
    url.searchParams.set('count', String(limit));
    url.searchParams.set('mkt', 'zh-CN');

    const response = await fetch(url.toString(), {
      headers: {
        'Ocp-Apim-Subscription-Key': this.apiKey('bing'),
        Accept: 'application/json',
        'User-Agent': REQUEST_UA,
      },
      signal: AbortSignal.timeout(this.timeoutMs()),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);

    const data = (await response.json()) as BingResponse;
    return (data.webPages?.value ?? []).map((item) => ({
      title: item.name ?? '',
      url: item.url ?? '',
      snippet: item.snippet ?? '',
    }));
  }

  private async requestExa(question: string, limit: number): Promise<RawSearchItem[]> {
    const response = await fetch('https://api.exa.ai/search', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': this.apiKey('exa'),
      },
      body: JSON.stringify({
        query: question,
        numResults: limit,
        contents: { text: { maxCharacters: MAX_SNIPPET_CHARS } },
      }),
      signal: AbortSignal.timeout(this.timeoutMs()),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);

    const data = (await response.json()) as ExaResponse;
    return (data.results ?? []).map((item) => ({
      title: item.title ?? '',
      url: item.url ?? '',
      snippet: item.text ?? '',
    }));
  }

  private normalize(items: RawSearchItem[], limit: number): WebSearchResultItem[] {
    const results: WebSearchResultItem[] = [];
    const seen = new Set<string>();
    const domainCount = new Map<string, number>();

    for (const item of items) {
      const url = item.url.trim();
      if (!/^https?:\/\//i.test(url) || seen.has(url)) continue;

      let domain = '';
      try {
        domain = new URL(url).hostname;
      } catch {
        continue;
      }

      const used = domainCount.get(domain) ?? 0;
      if (used >= MAX_RESULTS_PER_DOMAIN) continue;

      seen.add(url);
      domainCount.set(domain, used + 1);
      results.push({
        title: item.title.trim() || url,
        url,
        snippet: item.snippet.trim().slice(0, MAX_SNIPPET_CHARS),
      });
      if (results.length >= limit) break;
    }

    return results;
  }
}
