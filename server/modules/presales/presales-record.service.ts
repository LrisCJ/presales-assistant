import { Inject, Injectable, NotFoundException } from '@nestjs/common';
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

import { presalesDoc, presalesRecord } from '@server/database/schema';
import { isPresalesRecordType } from '@shared/api.interface';
import type {
  CreateRecordRequest,
  PresalesRecord,
  PresalesRecordSummary,
  PresalesStats,
  RecordListQuery,
  RecordListResponse,
} from '@shared/api.interface';

const recordSummaryColumns = {
  id: presalesRecord.id,
  type: presalesRecord.type,
  title: presalesRecord.title,
  customer: presalesRecord.customer,
  content: presalesRecord.content,
  createdAt: presalesRecord.createdAt,
  createdBy: sql<string | null>`(${presalesRecord.createdBy}).user_id`,
};

interface RecordSummaryRow {
  id: string;
  type: string;
  title: string;
  customer: string | null;
  content: string;
  createdAt: Date;
  createdBy: string | null;
}

const toSummary = (row: RecordSummaryRow): PresalesRecordSummary => ({
  id: row.id,
  type: isPresalesRecordType(row.type) ? row.type : 'question',
  title: row.title,
  customer: row.customer,
  preview: row.content.slice(0, 160),
  createdAt: row.createdAt.toISOString(),
  createdBy: row.createdBy,
});

@Injectable()
export class PresalesRecordService {
  constructor(
    @Inject(DRIZZLE_DATABASE)
    private readonly db: PostgresJsDatabase,
  ) {}

  async list(query: RecordListQuery): Promise<RecordListResponse> {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 12;
    const conditions: SQL[] = [];

    if (query.type) {
      conditions.push(eq(presalesRecord.type, query.type));
    }
    if (query.keyword?.trim()) {
      const pattern = `%${query.keyword.trim()}%`;
      const keywordCondition = or(
        ilike(presalesRecord.title, pattern),
        ilike(presalesRecord.input, pattern),
        ilike(presalesRecord.customer, pattern),
      );
      if (keywordCondition) conditions.push(keywordCondition);
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    const rows: RecordSummaryRow[] = await this.db
      .select(recordSummaryColumns)
      .from(presalesRecord)
      .where(whereClause)
      .orderBy(desc(presalesRecord.createdAt))
      .limit(pageSize)
      .offset((page - 1) * pageSize);

    const [totalRow] = await this.db
      .select({ value: count() })
      .from(presalesRecord)
      .where(whereClause);

    return {
      items: rows.map(toSummary),
      total: totalRow?.value ?? 0,
      page,
      pageSize,
    };
  }

  async getById(id: string): Promise<PresalesRecord> {
    const rows = await this.db
      .select({
        id: presalesRecord.id,
        type: presalesRecord.type,
        title: presalesRecord.title,
        customer: presalesRecord.customer,
        input: presalesRecord.input,
        content: presalesRecord.content,
        docIds: presalesRecord.docIds,
        createdAt: presalesRecord.createdAt,
        createdBy: sql<string | null>`(${presalesRecord.createdBy}).user_id`,
      })
      .from(presalesRecord)
      .where(eq(presalesRecord.id, id))
      .limit(1);

    const row = rows[0];
    if (!row) throw new NotFoundException('记录不存在或已被删除');

    const docIds = row.docIds ?? [];
    let docNames: string[] = [];
    if (docIds.length > 0) {
      const docs = await this.db
        .select({ id: presalesDoc.id, name: presalesDoc.name })
        .from(presalesDoc)
        .where(inArray(presalesDoc.id, docIds));
      const nameMap = new Map<string, string>(
        docs.map((doc: { id: string; name: string }) => [doc.id, doc.name]),
      );
      docNames = docIds
        .map((docId: string) => nameMap.get(docId))
        .filter((name: string | undefined): name is string => Boolean(name));
    }

    return {
      ...toSummary({
        id: row.id,
        type: row.type,
        title: row.title,
        customer: row.customer,
        content: row.content,
        createdAt: row.createdAt,
        createdBy: row.createdBy,
      }),
      input: row.input,
      content: row.content,
      docIds,
      docNames,
    };
  }

  async create(dto: CreateRecordRequest, userId: string): Promise<PresalesRecord> {
    const [created] = await this.db
      .insert(presalesRecord)
      .values({
        type: dto.type,
        title: dto.title.trim(),
        customer: dto.customer?.trim() || null,
        input: dto.input,
        content: dto.content,
        docIds: dto.docIds ?? [],
        createdBy: userId,
        updatedBy: userId,
      })
      .returning({ id: presalesRecord.id });

    return this.getById(created.id);
  }

  async remove(id: string): Promise<{ id: string }> {
    const removed = await this.db
      .delete(presalesRecord)
      .where(eq(presalesRecord.id, id))
      .returning({ id: presalesRecord.id });
    if (removed.length === 0) throw new NotFoundException('记录不存在或已被删除');
    return { id };
  }

  async stats(): Promise<PresalesStats> {
    const [docRow] = await this.db
      .select({ value: count() })
      .from(presalesDoc);
    const typeRows = await this.db
      .select({ type: presalesRecord.type, value: count() })
      .from(presalesRecord)
      .groupBy(presalesRecord.type);

    const countOf = (type: string): number =>
      typeRows.find((row: { type: string; value: number }) => row.type === type)
        ?.value ?? 0;

    return {
      docCount: docRow?.value ?? 0,
      questionCount: countOf('question'),
      solutionCount: countOf('solution'),
    };
  }
}
