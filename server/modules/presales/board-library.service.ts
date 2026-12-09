import { Inject, Injectable, Logger } from '@nestjs/common';
import { and, asc, eq, ilike, inArray, or, sql } from 'drizzle-orm';
import {
  DRIZZLE_DATABASE,
  type PostgresJsDatabase,
} from '@lark-apaas/fullstack-nestjs-core';

import { boardRepoFile } from '@server/database/schema';
import {
  BOARD_FILE_CATEGORIES,
  BOARD_FILE_CATEGORY_LABELS,
  isBoardFileCategory,
  type BoardFileCategory,
  type BoardLibraryBoardOption,
  type BoardLibraryCategoryOption,
  type BoardLibraryQuery,
  type BoardLibraryResponse,
  type BoardLibrarySyncResult,
  type BoardRepoFile,
} from '@shared/api.interface';
import { normalizeMatchText } from '@shared/text-match';
import {
  boardDownloadUrl,
  boardFileUrl,
  CARRIER_GROUP_DIRS,
  extractBoardTokens,
  normalizeBoardCategory,
  type BoardLibrarySection,
} from './board-library';

const TREE_URL =
  'https://api.github.com/repos/Seeed-Studio/OSHW-Jetson-Series/git/trees/main?recursive=1';
const MAX_PAGE_SIZE = 100;
const DEFAULT_PAGE_SIZE = 30;
const CACHE_TTL_MS = 5 * 60 * 1000;
const MAX_SECTIONS = 3;
const SKU_PATTERN = /(?<!\d)(\d{9,11})(?!\d)/;
const GROUP_BY_DIR: Record<string, string> = Object.fromEntries(
  Object.entries(CARRIER_GROUP_DIRS).map(([key, dir]: [string, string]) => [
    dir,
    key,
  ]),
);

interface GithubTreeEntry {
  path: string;
  type: string;
}

interface GithubTreeResponse {
  truncated?: boolean;
  tree?: GithubTreeEntry[];
}

interface ParsedFile {
  repoPath: string;
  board: string;
  carrierGroup: string;
  category: BoardFileCategory;
  fileName: string;
  ext: string;
  sku: string | null;
  url: string;
  downloadUrl: string;
}

const parseTree = (tree: GithubTreeEntry[]): ParsedFile[] => {
  const parsed: ParsedFile[] = [];
  tree.forEach((entry: GithubTreeEntry) => {
    if (entry.type !== 'blob') return;
    const parts: string[] = entry.path.split('/');
    const carrierGroup: string | undefined = GROUP_BY_DIR[parts[0]];
    if (carrierGroup === undefined || parts.length < 3) return;
    const board: string = parts[1];
    const rest: string[] = parts.slice(2);
    const fileName: string = rest[rest.length - 1];
    const dir: string =
      rest.length >= 2 ? rest[rest.length - 2] : '';
    const dotIndex: number = fileName.lastIndexOf('.');
    const ext: string =
      dotIndex > 0 ? fileName.slice(dotIndex + 1).toLowerCase() : '';
    const category: BoardFileCategory =
      rest.length >= 2
        ? normalizeBoardCategory(dir)
        : ext === 'md'
          ? 'readme'
          : 'other';
    const skuMatch: RegExpMatchArray | null = fileName.match(SKU_PATTERN);
    parsed.push({
      repoPath: entry.path,
      board,
      carrierGroup,
      category,
      fileName,
      ext,
      sku: skuMatch ? skuMatch[1] : null,
      url: boardFileUrl(entry.path),
      downloadUrl: boardDownloadUrl(entry.path),
    });
  });
  return parsed;
};

const toBoardRepoFile = (row: {
  id: string;
  board: string;
  carrierGroup: string;
  category: string;
  fileName: string;
  ext: string;
  sku: string | null;
  url: string;
  downloadUrl: string | null;
}): BoardRepoFile => ({
  id: row.id,
  board: row.board,
  carrierGroup: row.carrierGroup,
  category: isBoardFileCategory(row.category) ? row.category : 'other',
  fileName: row.fileName,
  ext: row.ext,
  sku: row.sku,
  url: row.url,
  downloadUrl: row.downloadUrl,
});

@Injectable()
export class BoardLibraryService {
  private readonly logger = new Logger(BoardLibraryService.name);
  private cache: { rows: BoardRepoFile[]; at: number } | null = null;

  constructor(
    @Inject(DRIZZLE_DATABASE)
    private readonly db: PostgresJsDatabase,
  ) {}

  /** 从 GitHub 拉全量文件树并落库（仓库更新后重新点一次即可） */
  async sync(): Promise<BoardLibrarySyncResult> {
    const response: Response = await fetch(TREE_URL, {
      headers: {
        accept: 'application/vnd.github+json',
        'user-agent': 'presales-assistant',
      },
      signal: AbortSignal.timeout(30000),
    });
    if (!response.ok) {
      throw new Error(`GitHub 仓库读取失败（HTTP ${response.status}）`);
    }
    const payload: GithubTreeResponse =
      (await response.json()) as GithubTreeResponse;
    const parsed: ParsedFile[] = parseTree(payload.tree ?? []);
    if (parsed.length === 0) {
      throw new Error('GitHub 仓库没有解析到任何文件');
    }

    const existing: { id: string; repoPath: string }[] = await this.db
      .select({ id: boardRepoFile.id, repoPath: boardRepoFile.repoPath })
      .from(boardRepoFile);
    const existingPaths: Set<string> = new Set(
      existing.map((row: { repoPath: string }) => row.repoPath),
    );
    const incomingPaths: Set<string> = new Set(
      parsed.map((file: ParsedFile) => file.repoPath),
    );
    const toInsert: ParsedFile[] = parsed.filter(
      (file: ParsedFile) => !existingPaths.has(file.repoPath),
    );
    const toRemove: string[] = existing
      .filter((row: { repoPath: string }) => !incomingPaths.has(row.repoPath))
      .map((row: { id: string }) => row.id);

    await this.insertInBatches(toInsert);
    await this.deleteInBatches(toRemove);
    this.cache = null;
    this.logger.log(
      `开源资料同步完成：新增 ${toInsert.length}，删除 ${toRemove.length}，仓库共 ${parsed.length}`,
    );
    return {
      total: parsed.length,
      inserted: toInsert.length,
      updated: 0,
      removed: toRemove.length,
    };
  }

  private async insertInBatches(rows: ParsedFile[]): Promise<void> {
    const batchSize = 200;
    for (let index = 0; index < rows.length; index += batchSize) {
      const batch: ParsedFile[] = rows.slice(index, index + batchSize);
      await this.db.insert(boardRepoFile).values(batch);
    }
  }

  private async deleteInBatches(ids: string[]): Promise<void> {
    const batchSize = 200;
    for (let index = 0; index < ids.length; index += batchSize) {
      const batch: string[] = ids.slice(index, index + batchSize);
      await this.db
        .delete(boardRepoFile)
        .where(inArray(boardRepoFile.id, batch));
    }
  }

  async list(query: BoardLibraryQuery): Promise<BoardLibraryResponse> {
    const page: number = query.page && query.page > 0 ? query.page : 1;
    const rawSize: number =
      query.pageSize && query.pageSize > 0
        ? query.pageSize
        : DEFAULT_PAGE_SIZE;
    const pageSize: number = Math.min(rawSize, MAX_PAGE_SIZE);
    const keyword: string = query.keyword?.trim() ?? '';
    const conditions = [
      query.board ? eq(boardRepoFile.board, query.board) : undefined,
      query.category
        ? eq(boardRepoFile.category, query.category)
        : undefined,
      keyword.length > 0
        ? or(
            ilike(boardRepoFile.fileName, `%${keyword}%`),
            ilike(boardRepoFile.board, `%${keyword}%`),
            ilike(boardRepoFile.sku, `%${keyword}%`),
          )
        : undefined,
    ].filter((item) => item !== undefined);

    const whereClause =
      conditions.length > 0 ? and(...conditions) : undefined;

    const rows: {
      id: string;
      board: string;
      carrierGroup: string;
      category: string;
      fileName: string;
      ext: string;
      sku: string | null;
      url: string;
      downloadUrl: string | null;
    }[] = await this.db
      .select({
        id: boardRepoFile.id,
        board: boardRepoFile.board,
        carrierGroup: boardRepoFile.carrierGroup,
        category: boardRepoFile.category,
        fileName: boardRepoFile.fileName,
        ext: boardRepoFile.ext,
        sku: boardRepoFile.sku,
        url: boardRepoFile.url,
        downloadUrl: boardRepoFile.downloadUrl,
      })
      .from(boardRepoFile)
      .where(whereClause)
      .orderBy(
        sql`case ${boardRepoFile.category}
          when 'schematic' then 0
          when '3d' then 1
          when 'layout' then 2
          when 'mechanical' then 3
          when 'manual' then 4
          when 'datasheet' then 5
          when 'certificate' then 6
          when 'firmware' then 7
          else 8 end`,
        asc(boardRepoFile.board),
        asc(boardRepoFile.fileName),
      )
      .limit(pageSize)
      .offset((page - 1) * pageSize);

    const totalRows: { value: number }[] = await this.db
      .select({ value: sql<number>`count(*)::int` })
      .from(boardRepoFile)
      .where(whereClause);

    const boardRows: {
      board: string;
      carrierGroup: string;
      value: number;
    }[] = await this.db
      .select({
        board: boardRepoFile.board,
        carrierGroup: boardRepoFile.carrierGroup,
        value: sql<number>`count(*)::int`,
      })
      .from(boardRepoFile)
      .groupBy(boardRepoFile.board, boardRepoFile.carrierGroup)
      .orderBy(asc(boardRepoFile.board));

    const categoryRows: { category: string; value: number }[] = await this.db
      .select({
        category: boardRepoFile.category,
        value: sql<number>`count(*)::int`,
      })
      .from(boardRepoFile)
      .groupBy(boardRepoFile.category);

    const syncedRows: { value: string | null }[] = await this.db
      .select({
        value: sql<string | null>`max(${boardRepoFile.updatedAt})::text`,
      })
      .from(boardRepoFile);

    const countMap: Map<string, number> = new Map(
      categoryRows.map((row: { category: string; value: number }) => [
        row.category,
        row.value,
      ]),
    );
    const categories: BoardLibraryCategoryOption[] = BOARD_FILE_CATEGORIES
      .filter((key: BoardFileCategory) => (countMap.get(key) ?? 0) > 0)
      .map((key: BoardFileCategory) => ({
        category: key,
        label: BOARD_FILE_CATEGORY_LABELS[key],
        count: countMap.get(key) ?? 0,
      }));
    const boards: BoardLibraryBoardOption[] = boardRows.map(
      (row: { board: string; carrierGroup: string; value: number }) => ({
        board: row.board,
        carrierGroup: row.carrierGroup,
        count: row.value,
      }),
    );

    return {
      items: rows.map(
        (row: Parameters<typeof toBoardRepoFile>[0]) => toBoardRepoFile(row),
      ),
      total: totalRows[0]?.value ?? 0,
      page,
      pageSize,
      boards,
      categories,
      syncedAt: syncedRows[0]?.value ?? null,
    };
  }

  /** 问答用：按产品 SKU / 产品名匹配载板，返回该载板的文件清单 */
  async matchForProducts(
    products: { sku: string; productName: string }[],
  ): Promise<BoardLibrarySection[]> {
    if (products.length === 0) return [];
    const rows: BoardRepoFile[] = await this.loadRows();
    if (rows.length === 0) return [];

    const skus: string[] = products
      .map((item) => item.sku.trim())
      .filter((sku: string) => sku.length > 0);
    const productKeys: string[] = products
      .map((item) => normalizeMatchText(item.productName))
      .filter((key: string) => key.length > 0);

    const boards: Map<string, { carrierGroup: string; skuHit: number }> =
      new Map();
    rows.forEach((row: BoardRepoFile) => {
      const current = boards.get(row.board);
      const skuHit: boolean =
        row.sku !== null && skus.includes(row.sku);
      if (current === undefined) {
        boards.set(row.board, {
          carrierGroup: row.carrierGroup,
          skuHit: skuHit ? 1 : 0,
        });
        return;
      }
      if (skuHit) current.skuHit += 1;
    });

    const boardKeys: string[] = [...boards.keys()];
    const nameMatched: string[] = boardKeys.filter((board: string) => {
      const boardKey: string = normalizeMatchText(board);
      if (boardKey.length < 6) return false;
      return productKeys.some(
        (productKey: string) =>
          productKey.includes(boardKey) || boardKey.includes(productKey),
      );
    });

    const picked: string[] = [...new Set<string>([
      ...boardKeys.filter(
        (board: string) => (boards.get(board)?.skuHit ?? 0) >= 2,
      ),
      ...nameMatched,
    ])].sort((left: string, right: string) => {
      const skuDiff: number =
        (boards.get(right)?.skuHit ?? 0) - (boards.get(left)?.skuHit ?? 0);
      if (skuDiff !== 0) return skuDiff;
      return right.length - left.length;
    });

    return picked.slice(0, MAX_SECTIONS).map((board: string) => ({
      board,
      carrierGroup: boards.get(board)?.carrierGroup ?? 'computer',
      files: rows.filter((row: BoardRepoFile) => row.board === board),
      matchedSkus: skus,
    }));
  }

  /**
   * 问答用：产品没识别出来（客户只写系列名、载板名）时，直接用问题里的载板 / 型号 token 匹配仓库。
   * 例：「reComputer J401 载板原理图」→ 命中 reComputer J401 目录；「A205」→ 命中 reComputer A205 目录。
   */
  async matchFromQuestion(question: string): Promise<BoardLibrarySection[]> {
    const tokens: string[] = extractBoardTokens(question)
      .map((token: string) => normalizeMatchText(token))
      .filter((token: string) => token.length >= 3);
    if (tokens.length === 0) return [];

    const rows: BoardRepoFile[] = await this.loadRows();
    if (rows.length === 0) return [];

    const boards: Map<string, string> = new Map<string, string>();
    rows.forEach((row: BoardRepoFile) => {
      if (!boards.has(row.board)) boards.set(row.board, row.carrierGroup);
    });

    const picked: string[] = [...boards.keys()]
      .filter((board: string) => {
        const boardKey: string = normalizeMatchText(board);
        return tokens.some((token: string) => boardKey.includes(token));
      })
      .sort((left: string, right: string) => {
        const leftExact: boolean = tokens.some(
          (token: string) => normalizeMatchText(left) === token,
        );
        const rightExact: boolean = tokens.some(
          (token: string) => normalizeMatchText(right) === token,
        );
        if (leftExact !== rightExact) return leftExact ? -1 : 1;
        return left.length - right.length;
      });

    return picked.slice(0, MAX_SECTIONS).map((board: string) => ({
      board,
      carrierGroup: boards.get(board) ?? 'computer',
      files: rows.filter((row: BoardRepoFile) => row.board === board),
      matchedSkus: [],
    }));
  }

  private async loadRows(): Promise<BoardRepoFile[]> {
    const now: number = Date.now();
    if (this.cache !== null && now - this.cache.at < CACHE_TTL_MS) {
      return this.cache.rows;
    }
    const rows: BoardRepoFile[] = (
      await this.db
        .select({
          id: boardRepoFile.id,
          board: boardRepoFile.board,
          carrierGroup: boardRepoFile.carrierGroup,
          category: boardRepoFile.category,
          fileName: boardRepoFile.fileName,
          ext: boardRepoFile.ext,
          sku: boardRepoFile.sku,
          url: boardRepoFile.url,
          downloadUrl: boardRepoFile.downloadUrl,
        })
        .from(boardRepoFile)
    ).map((row: Parameters<typeof toBoardRepoFile>[0]) =>
      toBoardRepoFile(row),
    );
    this.cache = { rows, at: now };
    return rows;
  }
}
