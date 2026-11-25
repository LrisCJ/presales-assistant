import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { and, count, desc, eq, ilike, inArray, or } from 'drizzle-orm';
import {
  DRIZZLE_DATABASE,
  type PostgresJsDatabase,
} from '@lark-apaas/fullstack-nestjs-core';

import {
  type ImportModelRelationsRequest,
  type ImportModelRelationsResponse,
  type ModelRelation,
  type ModelRelationConfidence,
  type ModelRelationListResponse,
  type ModelRelationStatus,
  type ModelRelationType,
  type ReviewModelRelationsRequest,
  type ReviewModelRelationsResponse,
  type WikiCardInput,
} from '@shared/api.interface';
import { modelRelations } from '@server/database/schema';

const MODEL_TOKEN = /[A-Za-z]{1,4}\d{3,5}[A-Za-z]{0,2}/;

/** 从卡片名拆出型号：wiki 用 "reComputer J4011 / reComputer J4011B" 并列同平台型号 */
export function splitCardModels(name: string): string[] {
  const parts = name.split(/\s*[/／、,，]\s*/);
  const models: string[] = [];
  const seen = new Set<string>();
  for (const part of parts) {
    const value = part.replace(/\s+/g, ' ').trim();
    if (!value || !MODEL_TOKEN.test(value)) continue;
    const key = value.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    models.push(value);
  }
  return models;
}

/** 提取短型号标识（J4011B），用于在章节正文里判断是否直接包含该型号 */
export function modelKey(model: string): string {
  const match = model.match(MODEL_TOKEN);
  return match ? match[0] : model.replace(/\s+/g, '');
}

interface DraftRelation {
  modelName: string;
  inheritedModel: string;
  relationType: ModelRelationType;
  confidence: ModelRelationConfidence;
  evidence: string;
  category: string;
  sourceUrl: string;
}

function pairKey(a: string, b: string): string {
  return a.toLowerCase() < b.toLowerCase()
    ? `${a.toLowerCase()}||${b.toLowerCase()}`
    : `${b.toLowerCase()}||${a.toLowerCase()}`;
}

function pushPair(
  bucket: Map<string, DraftRelation>,
  left: string,
  right: string,
  relationType: ModelRelationType,
  confidence: ModelRelationConfidence,
  evidence: string,
  category: string,
  sourceUrl: string,
): void {
  if (left.toLowerCase() === right.toLowerCase()) return;
  const ordered =
    left.toLowerCase() < right.toLowerCase()
      ? { modelName: left, inheritedModel: right }
      : { modelName: right, inheritedModel: left };
  const key = pairKey(left, right);
  const existing = bucket.get(key);
  // 同卡并列（sibling）证据更强，已有同卡关系时不被跨卡关系覆盖
  if (existing && existing.relationType === 'sibling') return;
  bucket.set(key, {
    ...ordered,
    relationType,
    confidence,
    evidence,
    category,
    sourceUrl,
  });
}

/**
 * 由 wiki 卡片结构推导型号关系：
 * - 同一卡片内并列的型号 -> sibling（同系列同载板，仅 SoM 不同）
 * - 不同卡片指向同一详情页 -> same_platform（同硬件平台）
 */
export function buildDraftRelations(cards: WikiCardInput[]): DraftRelation[] {
  const bucket = new Map<string, DraftRelation>();
  const modelsByUrl = new Map<string, { models: string[]; category: string }>();

  for (const card of cards) {
    const models = splitCardModels(card.name);
    if (models.length === 0) continue;

    for (let i = 0; i < models.length; i += 1) {
      for (let j = i + 1; j < models.length; j += 1) {
        pushPair(
          bucket,
          models[i],
          models[j],
          'sibling',
          'high',
          card.name,
          card.category,
          card.detailUrl,
        );
      }
    }

    const entry = modelsByUrl.get(card.detailUrl);
    if (entry) {
      entry.models.push(...models);
    } else {
      modelsByUrl.set(card.detailUrl, { models: [...models], category: card.category });
    }
  }

  for (const [url, entry] of modelsByUrl) {
    const unique = [...new Set(entry.models)];
    for (let i = 0; i < unique.length; i += 1) {
      for (let j = i + 1; j < unique.length; j += 1) {
        pushPair(
          bucket,
          unique[i],
          unique[j],
          'same_platform',
          'medium',
          `同一详情页：${url}`,
          entry.category,
          url,
        );
      }
    }
  }

  return [...bucket.values()];
}

export interface InheritanceHint {
  /** 问题里的原始型号标识（J4011） */
  token: string;
  /** 提供规格的同平台型号全名（reComputer J4011B） */
  replacement: string;
  /** 同平台型号的短标识（J4011B） */
  replacementKey: string;
  sourceUrl: string;
  relationType: ModelRelationType;
}

@Injectable()
export class ModelRelationsService {
  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
  ) {}

  async importRelations(
    dto: ImportModelRelationsRequest,
  ): Promise<ImportModelRelationsResponse> {
    const drafts = buildDraftRelations(dto.cards ?? []);
    if (drafts.length === 0) {
      return {
        cards: dto.cards?.length ?? 0,
        models: 0,
        pairs: 0,
        created: 0,
        updated: 0,
        keptReviewed: 0,
      };
    }

    const modelSet = new Set<string>();
    for (const draft of drafts) {
      modelSet.add(draft.modelName);
      modelSet.add(draft.inheritedModel);
    }

    const modelNames = [...modelSet];
    const existing = await this.db
      .select({
        id: modelRelations.id,
        modelName: modelRelations.modelName,
        inheritedModel: modelRelations.inheritedModel,
        status: modelRelations.status,
      })
      .from(modelRelations)
      .where(
        or(
          inArray(modelRelations.modelName, modelNames),
          inArray(modelRelations.inheritedModel, modelNames),
        ),
      );

    const existingMap = new Map<string, { id: string; status: string }>();
    for (const row of existing) {
      existingMap.set(pairKey(row.modelName, row.inheritedModel), {
        id: row.id,
        status: row.status,
      });
    }

    const toInsert: (typeof modelRelations.$inferInsert)[] = [];
    const toUpdate: { id: string; draft: DraftRelation }[] = [];
    let keptReviewed = 0;

    for (const draft of drafts) {
      const hit = existingMap.get(pairKey(draft.modelName, draft.inheritedModel));
      if (!hit) {
        toInsert.push({
          modelName: draft.modelName,
          inheritedModel: draft.inheritedModel,
          relationType: draft.relationType,
          confidence: draft.confidence,
          category: draft.category,
          evidence: draft.evidence,
          sourceUrl: draft.sourceUrl,
          pageUrl: dto.pageUrl,
          status: 'pending',
        });
        continue;
      }
      if (hit.status !== 'pending') {
        keptReviewed += 1;
        continue;
      }
      toUpdate.push({ id: hit.id, draft });
    }

    if (toInsert.length > 0) {
      await this.db.insert(modelRelations).values(toInsert);
    }
    for (const item of toUpdate) {
      await this.db
        .update(modelRelations)
        .set({
          relationType: item.draft.relationType,
          confidence: item.draft.confidence,
          category: item.draft.category,
          evidence: item.draft.evidence,
          sourceUrl: item.draft.sourceUrl,
          pageUrl: dto.pageUrl,
          updatedAt: new Date(),
        })
        .where(eq(modelRelations.id, item.id));
    }

    return {
      cards: dto.cards?.length ?? 0,
      models: modelNames.length,
      pairs: drafts.length,
      created: toInsert.length,
      updated: toUpdate.length,
      keptReviewed,
    };
  }

  async list(query: {
    page: number;
    pageSize: number;
    status?: ModelRelationStatus;
    keyword?: string;
  }): Promise<ModelRelationListResponse> {
    const conditions = [];
    if (query.status) {
      conditions.push(eq(modelRelations.status, query.status));
    }
    if (query.keyword) {
      const pattern = `%${query.keyword}%`;
      conditions.push(
        or(
          ilike(modelRelations.modelName, pattern),
          ilike(modelRelations.inheritedModel, pattern),
        ),
      );
    }
    const where = conditions.length > 0 ? and(...conditions) : undefined;
    const offset = (query.page - 1) * query.pageSize;

    const rows = where
      ? await this.db
          .select()
          .from(modelRelations)
          .where(where)
          .orderBy(desc(modelRelations.createdAt))
          .limit(query.pageSize)
          .offset(offset)
      : await this.db
          .select()
          .from(modelRelations)
          .orderBy(desc(modelRelations.createdAt))
          .limit(query.pageSize)
          .offset(offset);

    const totals = where
      ? await this.db.select({ total: count() }).from(modelRelations).where(where)
      : await this.db.select({ total: count() }).from(modelRelations);

    return {
      items: rows.map((row) => this.toDomain(row)),
      total: Number(totals[0]?.total ?? 0),
      page: query.page,
      pageSize: query.pageSize,
    };
  }

  async review(
    userId: string,
    dto: ReviewModelRelationsRequest,
  ): Promise<ReviewModelRelationsResponse> {
    const note = dto.note?.trim() ?? '';
    if (dto.action === 'reject' && !note) {
      throw new BadRequestException('驳回需填写理由');
    }
    if (dto.ids.length === 0) {
      throw new BadRequestException('请选择要审核的关系');
    }

    const updated = await this.db
      .update(modelRelations)
      .set({
        status: dto.action === 'approve' ? 'approved' : 'rejected',
        reviewNote: note || null,
        reviewedAt: new Date(),
        reviewedBy: userId,
        updatedAt: new Date(),
        updatedBy: userId,
      })
      .where(inArray(modelRelations.id, dto.ids))
      .returning({ id: modelRelations.id });

    if (updated.length === 0) {
      throw new NotFoundException('关系不存在');
    }
    return { updated: updated.length };
  }

  /** 按问题里的型号查已审核的继承关系，返回可替代的型号 */
  async findInheritance(
    tokens: string[],
    question = '',
  ): Promise<InheritanceHint[]> {
    const cleaned = tokens
      .map((token) => token.trim())
      .filter((token) => token.length >= 3)
      .slice(0, 3);
    if (cleaned.length === 0) return [];

    const patterns = cleaned.flatMap((token) => [
      ilike(modelRelations.modelName, `%${token}%`),
      ilike(modelRelations.inheritedModel, `%${token}%`),
    ]);

    const rows = await this.db
      .select({
        modelName: modelRelations.modelName,
        inheritedModel: modelRelations.inheritedModel,
        relationType: modelRelations.relationType,
        sourceUrl: modelRelations.sourceUrl,
      })
      .from(modelRelations)
      .where(and(eq(modelRelations.status, 'approved'), or(...patterns)))
      .limit(60);

    const hints: InheritanceHint[] = [];
    const seen = new Set<string>();
    const lowerQuestion = question.toLowerCase();
    // 同一数字型号在多个产品线重复（Classic/Super/Mini/Robotics/Industrial/Rugged/reServer），
    // 优先问题里点名的产品线，其次型号全名最短的（即不带产品线前缀的经典命名）
    const productLines = [
      'super',
      'mini',
      'robotics',
      'industrial',
      'rugged',
      'reserver',
    ];
    const wantedLine =
      productLines.find((line) => lowerQuestion.includes(line)) ?? '';

    for (const token of cleaned) {
      const lower = token.toLowerCase();
      const matched = rows
        .map((row) => {
          const inLeft = row.modelName.toLowerCase().includes(lower);
          const inRight = row.inheritedModel.toLowerCase().includes(lower);
          if (!inLeft && !inRight) return null;
          const replacement = inLeft ? row.inheritedModel : row.modelName;
          const origin = inLeft ? row.modelName : row.inheritedModel;
          if (modelKey(replacement).toLowerCase() === lower) return null;
          return { row, replacement, origin };
        })
        .filter((item) => item !== null) as {
        row: (typeof rows)[number];
        replacement: string;
        origin: string;
      }[];

      matched.sort((a, b) => {
        const aLine =
          wantedLine && a.origin.toLowerCase().includes(wantedLine) ? 0 : 1;
        const bLine =
          wantedLine && b.origin.toLowerCase().includes(wantedLine) ? 0 : 1;
        if (aLine !== bLine) return aLine - bLine;
        return a.origin.length - b.origin.length;
      });

      let added = 0;
      for (const item of matched) {
        if (added >= 3) break;
        const key = `${lower}||${item.replacement.toLowerCase()}`;
        if (seen.has(key)) continue;
        seen.add(key);
        hints.push({
          token,
          replacement: item.replacement,
          replacementKey: modelKey(item.replacement),
          sourceUrl: item.row.sourceUrl,
          relationType: item.row.relationType as ModelRelationType,
        });
        added += 1;
        if (hints.length >= 6) return hints;
      }
    }

    return hints;
  }

  private toDomain(row: typeof modelRelations.$inferSelect): ModelRelation {
    return {
      id: row.id,
      modelName: row.modelName,
      inheritedModel: row.inheritedModel,
      relationType: row.relationType as ModelRelationType,
      confidence: row.confidence as ModelRelationConfidence,
      category: row.category,
      evidence: row.evidence,
      sourceUrl: row.sourceUrl,
      pageUrl: row.pageUrl,
      status: row.status as ModelRelationStatus,
      reviewNote: row.reviewNote ?? null,
      reviewedAt: row.reviewedAt ? row.reviewedAt.toISOString() : null,
      reviewedBy: row.reviewedBy ?? null,
      createdAt: row.createdAt.toISOString(),
    };
  }
}
