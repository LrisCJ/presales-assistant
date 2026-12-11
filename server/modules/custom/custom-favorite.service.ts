import { Inject, Injectable } from '@nestjs/common';
import { DRIZZLE_DATABASE, type PostgresJsDatabase } from '@lark-apaas/fullstack-nestjs-core';
import { and, desc, eq, inArray } from 'drizzle-orm';

import { customFavorite } from '@server/database/schema';
import type {
  CustomFavoriteItem,
  ToggleCustomFavoriteRequest,
  ToggleCustomFavoriteResponse,
} from '@shared/api.interface';

const toIso = (value: Date | string | null): string =>
  value instanceof Date ? value.toISOString() : (value ?? '');

@Injectable()
export class CustomFavoriteService {
  constructor(@Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase) {}

  async list(userId: string): Promise<CustomFavoriteItem[]> {
    const rows = await this.db
      .select()
      .from(customFavorite)
      .where(eq(customFavorite.ownerId, userId))
      .orderBy(desc(customFavorite.createdAt))
      .limit(100);

    return rows.map((row) => ({
      id: row.id,
      sku: row.sku,
      productName: row.productName,
      productUrl: row.productUrl,
      createdAt: toIso(row.createdAt),
    }));
  }

  async toggle(
    userId: string,
    input: ToggleCustomFavoriteRequest,
  ): Promise<ToggleCustomFavoriteResponse> {
    const existing = await this.db
      .select({ id: customFavorite.id })
      .from(customFavorite)
      .where(and(eq(customFavorite.ownerId, userId), eq(customFavorite.sku, input.sku)))
      .limit(1);

    if (existing[0]) {
      await this.db.delete(customFavorite).where(eq(customFavorite.id, existing[0].id));
      return { favorite: false };
    }

    await this.db.insert(customFavorite).values({
      ownerId: userId,
      sku: input.sku,
      productName: input.productName,
      productUrl: input.productUrl ?? null,
    });
    return { favorite: true };
  }

  async favoriteSkuSet(userId: string, skus: string[]): Promise<Set<string>> {
    if (skus.length === 0) return new Set<string>();
    const rows = await this.db
      .select({ sku: customFavorite.sku })
      .from(customFavorite)
      .where(and(eq(customFavorite.ownerId, userId), inArray(customFavorite.sku, skus)));
    return new Set(rows.map((row) => row.sku));
  }
}
