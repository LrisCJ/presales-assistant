import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { DRIZZLE_DATABASE, type PostgresJsDatabase } from '@lark-apaas/fullstack-nestjs-core';
import { and, count, desc, eq, ilike, inArray, or, type SQL } from 'drizzle-orm';

import { customProject, customProjectItem } from '@server/database/schema';
import type {
  CreateCustomProjectItemRequest,
  CreateCustomProjectRequest,
  CustomProject,
  CustomProjectItem,
  CustomProjectListResponse,
  CustomProjectStatus,
  CustomProjectSummary,
  UpdateCustomProjectRequest,
} from '@shared/api.interface';

import type { CustomProjectQueryDto } from './custom.dto';

const toIso = (value: Date | string | null): string =>
  value instanceof Date ? value.toISOString() : (value ?? '');

@Injectable()
export class CustomProjectService {
  constructor(@Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase) {}

  async list(query: CustomProjectQueryDto): Promise<CustomProjectListResponse> {
    const conditions: SQL[] = [];
    if (query.status) {
      conditions.push(eq(customProject.status, query.status));
    }
    if (query.keyword) {
      const like = `%${query.keyword}%`;
      conditions.push(
        or(
          ilike(customProject.title, like),
          ilike(customProject.customer, like),
          ilike(customProject.requirement, like),
        ) as SQL,
      );
    }
    const where = conditions.length > 0 ? and(...conditions) : undefined;

    const rows = await this.db
      .select()
      .from(customProject)
      .where(where)
      .orderBy(desc(customProject.updatedAt))
      .limit(query.limit ?? 50);

    const ids = rows.map((row) => row.id);
    const counts = new Map<string, number>();
    if (ids.length > 0) {
      const itemRows = await this.db
        .select({ projectId: customProjectItem.projectId, value: count() })
        .from(customProjectItem)
        .where(inArray(customProjectItem.projectId, ids))
        .groupBy(customProjectItem.projectId);
      for (const item of itemRows) {
        counts.set(item.projectId, Number(item.value));
      }
    }

    const totalRows = await this.db.select({ value: count() }).from(customProject).where(where);

    return {
      items: rows.map((row) => this.toSummary(row, counts.get(row.id) ?? 0)),
      total: Number(totalRows[0]?.value ?? rows.length),
    };
  }

  async detail(id: string): Promise<CustomProject> {
    const rows = await this.db
      .select()
      .from(customProject)
      .where(eq(customProject.id, id))
      .limit(1);
    const row = rows[0];
    if (!row) throw new NotFoundException('项目不存在或已被删除');
    const items = await this.listItems(id);
    return this.toProject(row, items);
  }

  async create(
    input: CreateCustomProjectRequest,
    _ownerId: string | null,
  ): Promise<CustomProject> {
    const rows = await this.db
      .insert(customProject)
      .values({
        title: input.title.slice(0, 200),
        customer: input.customer?.slice(0, 120) ?? null,
        requirement: input.requirement.slice(0, 4000),
        tags: input.tags ?? [],
        status: input.status ?? 'evaluating',
        note: input.note?.slice(0, 4000) ?? null,
      })
      .returning();
    const row = rows[0];
    if (!row) throw new BadRequestException('项目创建失败');

    const items = input.items ?? [];
    if (items.length > 0) {
      await this.addItems(row.id, items);
    }
    return this.detail(row.id);
  }

  async update(
    id: string,
    input: UpdateCustomProjectRequest,
  ): Promise<CustomProject> {
    const patch: Partial<typeof customProject.$inferInsert> = { updatedAt: new Date() };
    if (input.title !== undefined) patch.title = input.title.slice(0, 200);
    if (input.customer !== undefined) patch.customer = input.customer.slice(0, 120);
    if (input.requirement !== undefined) patch.requirement = input.requirement.slice(0, 4000);
    if (input.tags !== undefined) patch.tags = input.tags;
    if (input.status !== undefined) patch.status = input.status;
    if (input.note !== undefined) patch.note = input.note.slice(0, 4000);

    const updated = await this.db
      .update(customProject)
      .set(patch)
      .where(eq(customProject.id, id))
      .returning({ id: customProject.id });
    if (updated.length === 0) throw new NotFoundException('项目不存在或已被删除');
    return this.detail(id);
  }

  async remove(id: string): Promise<{ deleted: boolean }> {
    const deleted = await this.db
      .delete(customProject)
      .where(eq(customProject.id, id))
      .returning({ id: customProject.id });
    if (deleted.length === 0) throw new NotFoundException('项目不存在或已被删除');
    await this.db.delete(customProjectItem).where(eq(customProjectItem.projectId, id));
    return { deleted: true };
  }

  async addItems(
    projectId: string,
    items: CreateCustomProjectItemRequest[],
  ): Promise<CustomProject> {
    const exists = await this.db
      .select({ id: customProject.id })
      .from(customProject)
      .where(eq(customProject.id, projectId))
      .limit(1);
    if (!exists[0]) throw new NotFoundException('项目不存在或已被删除');

    const current = await this.db
      .select({ value: count() })
      .from(customProjectItem)
      .where(eq(customProjectItem.projectId, projectId));
    let sortOrder = Number(current[0]?.value ?? 0);

    for (const item of items) {
      const duplicate = await this.db
        .select({ id: customProjectItem.id })
        .from(customProjectItem)
        .where(
          and(
            eq(customProjectItem.projectId, projectId),
            eq(customProjectItem.itemKind, item.itemKind),
            eq(customProjectItem.productName, item.productName),
            item.sku
              ? eq(customProjectItem.sku, item.sku)
              : eq(customProjectItem.productName, item.productName),
          ),
        )
        .limit(1);
      if (duplicate[0]) continue;

      await this.db.insert(customProjectItem).values({
        projectId,
        itemKind: item.itemKind,
        sku: item.sku?.slice(0, 32) ?? null,
        productName: item.productName.slice(0, 200),
        accessoryId: item.accessoryId ?? null,
        quantity: item.quantity ?? 1,
        note: item.note?.slice(0, 500) ?? null,
        sortOrder,
      });
      sortOrder += 1;
    }

    await this.db
      .update(customProject)
      .set({ updatedAt: new Date() })
      .where(eq(customProject.id, projectId));
    return this.detail(projectId);
  }

  async removeItem(projectId: string, itemId: string): Promise<CustomProject> {
    const deleted = await this.db
      .delete(customProjectItem)
      .where(
        and(
          eq(customProjectItem.projectId, projectId),
          eq(customProjectItem.id, itemId),
        ),
      )
      .returning({ id: customProjectItem.id });
    if (deleted.length === 0) throw new NotFoundException('条目不存在或已被删除');
    await this.db
      .update(customProject)
      .set({ updatedAt: new Date() })
      .where(eq(customProject.id, projectId));
    return this.detail(projectId);
  }

  private async listItems(projectId: string): Promise<CustomProjectItem[]> {
    const rows = await this.db
      .select()
      .from(customProjectItem)
      .where(eq(customProjectItem.projectId, projectId))
      .orderBy(customProjectItem.sortOrder, customProjectItem.createdAt);
    return rows.map((row) => ({
      id: row.id,
      projectId: row.projectId,
      itemKind: row.itemKind as CustomProjectItem['itemKind'],
      sku: row.sku,
      productName: row.productName,
      accessoryId: row.accessoryId,
      quantity: row.quantity,
      note: row.note,
      sortOrder: row.sortOrder,
    }));
  }

  private toSummary(row: typeof customProject.$inferSelect, itemCount: number): CustomProjectSummary {
    return {
      id: row.id,
      title: row.title,
      customer: row.customer,
      requirement: row.requirement,
      tags: row.tags ?? [],
      status: row.status as CustomProjectStatus,
      note: row.note,
      ownerId: null,
      itemCount,
      createdAt: toIso(row.createdAt),
      updatedAt: toIso(row.updatedAt),
    };
  }

  private toProject(
    row: typeof customProject.$inferSelect,
    items: CustomProjectItem[],
  ): CustomProject {
    return {
      id: row.id,
      title: row.title,
      customer: row.customer,
      requirement: row.requirement,
      tags: row.tags ?? [],
      status: row.status as CustomProjectStatus,
      note: row.note,
      ownerId: null,
      items,
      createdAt: toIso(row.createdAt),
      updatedAt: toIso(row.updatedAt),
    };
  }
}
