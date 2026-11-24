import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  and,
  count,
  desc,
  eq,
  ilike,
  inArray,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import {
  DRIZZLE_DATABASE,
  type PostgresJsDatabase,
} from '@lark-apaas/fullstack-nestjs-core';

import { presalesDoc } from '@server/database/schema';
import {
  DOC_CATEGORY_LABELS,
  isDocCategory,
  isDocStatus,
} from '@shared/api.interface';
import type {
  AiContextResponse,
  CreateDocRequest,
  DocListQuery,
  DocListResponse,
  PresalesDoc,
  UpdateDocRequest,
} from '@shared/api.interface';

import { rankDocsByQuestion } from './doc-rank';

const docColumns = {
  id: presalesDoc.id,
  name: presalesDoc.name,
  model: presalesDoc.model,
  category: presalesDoc.category,
  summary: presalesDoc.summary,
  highlights: presalesDoc.highlights,
  specs: presalesDoc.specs,
  scenarios: presalesDoc.scenarios,
  faq: presalesDoc.faq,
  tags: presalesDoc.tags,
  status: presalesDoc.status,
  createdAt: presalesDoc.createdAt,
  updatedAt: presalesDoc.updatedAt,
  createdBy: sql<string | null>`(${presalesDoc.createdBy}).user_id`,
};

interface DocRow {
  id: string;
  name: string;
  model: string | null;
  category: string;
  summary: string | null;
  highlights: string[] | null;
  specs: string | null;
  scenarios: string | null;
  faq: string | null;
  tags: string[] | null;
  status: string;
  createdAt: Date;
  updatedAt: Date;
  createdBy: string | null;
}

const toDoc = (row: DocRow): PresalesDoc => ({
  id: row.id,
  name: row.name,
  model: row.model,
  category: isDocCategory(row.category) ? row.category : 'other',
  summary: row.summary,
  highlights: row.highlights ?? [],
  specs: row.specs,
  scenarios: row.scenarios,
  faq: row.faq,
  tags: row.tags ?? [],
  status: isDocStatus(row.status) ? row.status : 'draft',
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
  createdBy: row.createdBy,
});

const renderDocForAi = (doc: PresalesDoc): string =>
  [
    `【资料名称】${doc.name}`,
    doc.model ? `【型号】${doc.model}` : '',
    `【分类】${DOC_CATEGORY_LABELS[doc.category]}`,
    doc.summary ? `【简介】${doc.summary}` : '',
    doc.highlights.length > 0 ? `【核心能力】${doc.highlights.join('；')}` : '',
    doc.specs ? `【技术参数】\n${doc.specs}` : '',
    doc.scenarios ? `【应用场景】${doc.scenarios}` : '',
    doc.faq ? `【常见问题】\n${doc.faq}` : '',
  ]
    .filter((line) => line.length > 0)
    .join('\n')
    .slice(0, 2600);

@Injectable()
export class PresalesDocService {
  constructor(
    @Inject(DRIZZLE_DATABASE)
    private readonly db: PostgresJsDatabase,
  ) {}

  async list(query: DocListQuery): Promise<DocListResponse> {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 12;
    const conditions: SQL[] = [];

    if (query.keyword?.trim()) {
      const pattern = `%${query.keyword.trim()}%`;
      const keywordCondition = or(
        ilike(presalesDoc.name, pattern),
        ilike(presalesDoc.model, pattern),
        ilike(presalesDoc.summary, pattern),
        ilike(presalesDoc.specs, pattern),
      );
      if (keywordCondition) conditions.push(keywordCondition);
    }
    if (query.category) {
      conditions.push(eq(presalesDoc.category, query.category));
    }
    if (query.status) {
      conditions.push(eq(presalesDoc.status, query.status));
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    const rows: DocRow[] = await this.db
      .select(docColumns)
      .from(presalesDoc)
      .where(whereClause)
      .orderBy(desc(presalesDoc.updatedAt))
      .limit(pageSize)
      .offset((page - 1) * pageSize);

    const [totalRow] = await this.db
      .select({ value: count() })
      .from(presalesDoc)
      .where(whereClause);

    return {
      items: rows.map(toDoc),
      total: totalRow?.value ?? 0,
      page,
      pageSize,
    };
  }

  async getById(id: string): Promise<PresalesDoc> {
    const rows: DocRow[] = await this.db
      .select(docColumns)
      .from(presalesDoc)
      .where(eq(presalesDoc.id, id))
      .limit(1);
    const row = rows[0];
    if (!row) throw new NotFoundException('资料不存在或已被删除');
    return toDoc(row);
  }

  async create(dto: CreateDocRequest, userId: string): Promise<PresalesDoc> {
    const name = dto.name.trim();
    if (!name) throw new BadRequestException('产品名称不能为空');

    const [created] = await this.db
      .insert(presalesDoc)
      .values({
        name,
        model: dto.model?.trim() || null,
        category: dto.category,
        summary: dto.summary?.trim() || null,
        highlights: dto.highlights ?? [],
        specs: dto.specs?.trim() || null,
        scenarios: dto.scenarios?.trim() || null,
        faq: dto.faq?.trim() || null,
        tags: dto.tags ?? [],
        status: dto.status ?? 'published',
        createdBy: userId,
        updatedBy: userId,
      })
      .returning({ id: presalesDoc.id });

    return this.getById(created.id);
  }

  async update(
    id: string,
    dto: UpdateDocRequest,
    userId: string,
  ): Promise<PresalesDoc> {
    const patch: Partial<typeof presalesDoc.$inferInsert> = {};

    if (dto.name !== undefined) {
      const name = dto.name.trim();
      if (!name) throw new BadRequestException('产品名称不能为空');
      patch.name = name;
    }
    if (dto.model !== undefined) patch.model = dto.model.trim() || null;
    if (dto.category !== undefined) patch.category = dto.category;
    if (dto.summary !== undefined) patch.summary = dto.summary.trim() || null;
    if (dto.highlights !== undefined) patch.highlights = dto.highlights;
    if (dto.specs !== undefined) patch.specs = dto.specs.trim() || null;
    if (dto.scenarios !== undefined) patch.scenarios = dto.scenarios.trim() || null;
    if (dto.faq !== undefined) patch.faq = dto.faq.trim() || null;
    if (dto.tags !== undefined) patch.tags = dto.tags;
    if (dto.status !== undefined) patch.status = dto.status;

    if (Object.keys(patch).length === 0) {
      throw new BadRequestException('未提供可更新字段');
    }

    patch.updatedAt = new Date();
    patch.updatedBy = userId;

    const updated = await this.db
      .update(presalesDoc)
      .set(patch)
      .where(eq(presalesDoc.id, id))
      .returning({ id: presalesDoc.id });
    if (updated.length === 0) throw new NotFoundException('资料不存在或已被删除');

    return this.getById(id);
  }

  async remove(id: string): Promise<{ id: string }> {
    const removed = await this.db
      .delete(presalesDoc)
      .where(eq(presalesDoc.id, id))
      .returning({ id: presalesDoc.id });
    if (removed.length === 0) throw new NotFoundException('资料不存在或已被删除');
    return { id };
  }

  async buildAiContext(
    question: string,
    docIds?: string[],
  ): Promise<AiContextResponse> {
    let docs: PresalesDoc[] = [];

    if (docIds && docIds.length > 0) {
      const rows: DocRow[] = await this.db
        .select(docColumns)
        .from(presalesDoc)
        .where(inArray(presalesDoc.id, docIds))
        .limit(6);
      docs = rows.map(toDoc);
    } else {
      const rows: DocRow[] = await this.db
        .select(docColumns)
        .from(presalesDoc)
        .where(eq(presalesDoc.status, 'published'))
        .orderBy(desc(presalesDoc.updatedAt))
        .limit(40);
      docs = rankDocsByQuestion(rows.map(toDoc), question).slice(0, 5);
    }

    if (docs.length === 0) {
      throw new BadRequestException('没有可用的产品技术资料，请先在资料库录入');
    }

    return {
      context: docs.map(renderDocForAi).join('\n\n'),
      docs: docs.map((doc) => ({
        id: doc.id,
        name: doc.name,
        category: doc.category,
        model: doc.model,
      })),
    };
  }
}
