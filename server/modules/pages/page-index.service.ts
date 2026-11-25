import {
  BadGatewayException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { DRIZZLE_DATABASE, type PostgresJsDatabase } from '@lark-apaas/fullstack-nestjs-core';
import { and, count, desc, eq, ilike, or, type SQL } from 'drizzle-orm';

import type { PageDetail, PageIndexItem, PageListResult } from '@shared/api.interface';
import { pageIndex } from '@server/database/schema';
import { assertFetchableUrl } from '../rag/link-extractor';
import { WebPageService, type WebPageContent } from '../rag/web-page.service';

const CACHE_TTL_DAYS = 7;
const CACHE_TTL_MS = CACHE_TTL_DAYS * 24 * 60 * 60 * 1000;
const PREVIEW_LENGTH = 200;
const MAX_PAGE_SIZE = 50;

export interface IndexedPage {
  page: WebPageContent;
  fromCache: boolean;
}

type PageRow = typeof pageIndex.$inferSelect;

interface PageListRow {
  url: string;
  title: string;
  sourceDomain: string;
  fetchedAt: Date;
  enabled: boolean;
  content: string;
}

function normalizeUrl(rawUrl: string): string {
  const parsed = assertFetchableUrl(rawUrl.trim());
  parsed.hash = '';
  return parsed.toString();
}

function domainOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./i, '');
  } catch {
    return '';
  }
}

function isFresh(fetchedAt: Date): boolean {
  return Date.now() - new Date(fetchedAt).getTime() < CACHE_TTL_MS;
}

function toContent(row: PageRow): WebPageContent {
  return {
    url: row.url,
    title: row.title,
    text: row.content,
    charCount: row.content.length,
  };
}

function toDetail(row: PageRow): PageDetail {
  return {
    url: row.url,
    title: row.title,
    sourceDomain: row.sourceDomain,
    charCount: row.content.length,
    contentPreview: row.content.slice(0, PREVIEW_LENGTH),
    content: row.content,
    enabled: row.enabled,
    fetchedAt: new Date(row.fetchedAt).toISOString(),
  };
}

@Injectable()
export class PageIndexService {
  private readonly logger = new Logger(PageIndexService.name);

  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
    private readonly webPageService: WebPageService,
  ) {}

  /** 回答链路使用：7 天内命中缓存，过期重抓，重抓失败回退旧内容 */
  async getOrFetch(rawUrl: string): Promise<IndexedPage | null> {
    const url = normalizeUrl(rawUrl);
    const cached = await this.findByUrl(url);

    if (cached && !cached.enabled) return null;
    if (cached && isFresh(cached.fetchedAt)) {
      return { page: toContent(cached), fromCache: true };
    }

    try {
      const page = await this.webPageService.read(url);
      await this.upsertContent(page);
      return { page, fromCache: false };
    } catch (error) {
      this.logger.warn(
        `page fetch failed: ${url}`,
        error instanceof Error ? error.message : String(error),
      );
      if (cached) return { page: toContent(cached), fromCache: true };
      throw error;
    }
  }

  async upsertFromUrl(
    rawUrl: string,
    options: { enabled?: boolean; refresh?: boolean },
  ): Promise<PageDetail> {
    const url = normalizeUrl(rawUrl);
    const cached = await this.findByUrl(url);

    if (cached && options.refresh !== true && isFresh(cached.fetchedAt)) {
      if (options.enabled !== undefined && options.enabled !== cached.enabled) {
        const updated = await this.setEnabled(url, options.enabled);
        return toDetail(updated);
      }
      return toDetail(cached);
    }

    try {
      const page = await this.webPageService.read(url);
      const row = await this.upsertContent(page, options.enabled);
      return toDetail(row);
    } catch (error) {
      this.logger.warn(
        `index page failed: ${url}`,
        error instanceof Error ? error.message : String(error),
      );
      throw new BadGatewayException(
        `抓取失败，可能被反爬或需要浏览器渲染：${url}`,
      );
    }
  }

  async detail(rawUrl: string): Promise<PageDetail> {
    const row = await this.findByUrl(normalizeUrl(rawUrl));
    if (!row) throw new NotFoundException('该链接尚未建立索引');
    return toDetail(row);
  }

  async list(params: {
    page: number;
    pageSize: number;
    keyword?: string;
    domain?: string;
    enabled?: boolean;
  }): Promise<PageListResult> {
    const page = Math.max(params.page, 1);
    const pageSize = Math.min(Math.max(params.pageSize, 1), MAX_PAGE_SIZE);
    const offset = (page - 1) * pageSize;

    const conditions: SQL[] = [];
    const keyword = params.keyword?.trim();
    if (keyword) {
      const pattern = `%${keyword}%`;
      const condition = or(ilike(pageIndex.url, pattern), ilike(pageIndex.title, pattern));
      if (condition) conditions.push(condition);
    }
    const domain = params.domain?.trim();
    if (domain) conditions.push(eq(pageIndex.sourceDomain, domain));
    if (params.enabled !== undefined) {
      conditions.push(eq(pageIndex.enabled, params.enabled));
    }

    const where = conditions.length > 0 ? and(...conditions) : undefined;

    const rows: PageListRow[] = await this.db
      .select({
        url: pageIndex.url,
        title: pageIndex.title,
        sourceDomain: pageIndex.sourceDomain,
        fetchedAt: pageIndex.fetchedAt,
        enabled: pageIndex.enabled,
        content: pageIndex.content,
      })
      .from(pageIndex)
      .where(where)
      .orderBy(desc(pageIndex.fetchedAt))
      .limit(pageSize)
      .offset(offset);

    const totalRows = await this.db
      .select({ total: count() })
      .from(pageIndex)
      .where(where);

    const items: PageIndexItem[] = rows.map((row: PageListRow) => ({
      url: row.url,
      title: row.title,
      sourceDomain: row.sourceDomain,
      charCount: row.content.length,
      contentPreview: row.content.slice(0, PREVIEW_LENGTH),
      enabled: row.enabled,
      fetchedAt: new Date(row.fetchedAt).toISOString(),
    }));

    return {
      items,
      total: Number(totalRows[0]?.total ?? 0),
      page,
      pageSize,
    };
  }

  async remove(rawUrl: string): Promise<void> {
    const url = normalizeUrl(rawUrl);
    const deleted = await this.db
      .delete(pageIndex)
      .where(eq(pageIndex.url, url))
      .returning({ url: pageIndex.url });

    if (deleted.length === 0) throw new NotFoundException('该链接尚未建立索引');
  }

  private async findByUrl(url: string): Promise<PageRow | null> {
    const rows: PageRow[] = await this.db
      .select()
      .from(pageIndex)
      .where(eq(pageIndex.url, url))
      .limit(1);
    return rows[0] ?? null;
  }

  private async setEnabled(url: string, enabled: boolean): Promise<PageRow> {
    const rows: PageRow[] = await this.db
      .update(pageIndex)
      .set({ enabled, updatedAt: new Date() })
      .where(eq(pageIndex.url, url))
      .returning();

    const row = rows[0];
    if (!row) throw new NotFoundException('该链接尚未建立索引');
    return row;
  }

  private async upsertContent(
    page: WebPageContent,
    enabled?: boolean,
  ): Promise<PageRow> {
    const now = new Date();
    const sourceDomain = domainOf(page.url);

    const patch: Partial<typeof pageIndex.$inferInsert> = {
      title: page.title,
      content: page.text,
      sourceDomain,
      fetchedAt: now,
      updatedAt: now,
    };
    if (enabled !== undefined) patch.enabled = enabled;

    const rows: PageRow[] = await this.db
      .insert(pageIndex)
      .values({
        url: page.url,
        title: page.title,
        content: page.text,
        sourceDomain,
        fetchedAt: now,
        enabled: enabled ?? true,
      })
      .onConflictDoUpdate({ target: pageIndex.url, set: patch })
      .returning();

    const row = rows[0];
    if (!row) throw new Error('写入网页索引失败');
    return row;
  }
}
