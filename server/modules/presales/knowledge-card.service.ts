import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  DRIZZLE_DATABASE,
  type PostgresJsDatabase,
} from '@lark-apaas/fullstack-nestjs-core';
import { asc, eq } from 'drizzle-orm';

import { presalesKnowledgeCard } from '@server/database/schema';

import {
  rankKnowledgeCards,
  renderKnowledgeCards,
  type KnowledgeCardProductRef,
  type KnowledgeCardRow,
} from './knowledge-card';

const CACHE_TTL_MS = 5 * 60 * 1000;

@Injectable()
export class KnowledgeCardService {
  private readonly logger = new Logger(KnowledgeCardService.name);
  private cache: { loadedAt: number; rows: KnowledgeCardRow[] } | null = null;

  constructor(
    @Inject(DRIZZLE_DATABASE)
    private readonly db: PostgresJsDatabase,
  ) {}

  async buildContext(
    question: string,
    products: KnowledgeCardProductRef[],
  ): Promise<string> {
    try {
      const rows: KnowledgeCardRow[] = await this.listPublished();
      if (rows.length === 0) return '';
      return renderKnowledgeCards(rankKnowledgeCards(rows, question, products));
    } catch (error) {
      this.logger.warn(
        `knowledge card context failed: reason=${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return '';
    }
  }

  private async listPublished(): Promise<KnowledgeCardRow[]> {
    const now: number = Date.now();
    if (this.cache !== null && now - this.cache.loadedAt < CACHE_TTL_MS) {
      return this.cache.rows;
    }
    const rows: KnowledgeCardRow[] = await this.db
      .select({
        id: presalesKnowledgeCard.id,
        category: presalesKnowledgeCard.category,
        title: presalesKnowledgeCard.title,
        keywords: presalesKnowledgeCard.keywords,
        appliesTo: presalesKnowledgeCard.appliesTo,
        content: presalesKnowledgeCard.content,
        priority: presalesKnowledgeCard.priority,
      })
      .from(presalesKnowledgeCard)
      .where(eq(presalesKnowledgeCard.status, 'published'))
      .orderBy(asc(presalesKnowledgeCard.priority));
    this.cache = { loadedAt: now, rows };
    return rows;
  }
}
