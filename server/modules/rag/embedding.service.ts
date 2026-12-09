import { Inject, Injectable, Logger } from '@nestjs/common';
import { DRIZZLE_DATABASE, type PostgresJsDatabase } from '@lark-apaas/fullstack-nestjs-core';
import { sql, type SQL } from 'drizzle-orm';

import type { EmbeddingProgress, EmbeddingRunResult } from '@shared/api.interface';

/** 单批章节数：实测 40 行以内较稳，取 25 给失败二分留空间 */
const DEFAULT_BATCH_SIZE = 25;
/** runBatch 默认轮数，控制单次请求时长（每轮约 25~30 秒） */
const DEFAULT_ROUNDS = 2;
/** 二分定位失败条目的最大深度（25 条最坏 5 层） */
const MAX_SPLIT_DEPTH = 5;
/** 轮次间停顿：规避平台 SQL 代理紧邻请求时丢会话密钥的竞态 */
const ROUND_PAUSE_MS = 3000;
/** 二分重试前停顿 */
const SPLIT_PAUSE_MS = 2500;
/** 单个章节送入 embedding 的最大字符数 */
/** 失败原因入库截断长度 */
const MAX_ERROR_LENGTH = 500;
/** 失败登记初始退避秒数 */
const INITIAL_BACKOFF_SECONDS = 4;
/** 失败登记最大退避秒数 */
const MAX_BACKOFF_SECONDS = 300;

interface IdRow extends Record<string, unknown> {
  id: string;
}

interface ProgressRow extends Record<string, unknown> {
  total: number;
  done: number;
}

interface FailureSummaryRow extends Record<string, unknown> {
  failed: number;
  lastError: string | null;
}

/**
 * 章节向量回填流水线。
 *
 * 平台限制（实测）：写语句里调用 `rds_ai.ai_embed` 必须是
 * `UPDATE ... FROM (SELECT ...)` 形态；用 `WITH ... UPDATE` 的 CTE 形态会稳定报
 * `api_key is not provided`。另外紧邻/并发请求也会间歇出现同样的报错（表现为 1 秒内
 * 快速失败，而非模型侧限流的长耗时 429），因此改为串行小批 + 失败登记 + 退避重试。
 */
@Injectable()
export class EmbeddingService {
  private readonly logger = new Logger(EmbeddingService.name);

  constructor(@Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase) {}

  /** 兼容旧调用：跑一批缺失章节 */
  async embedMissing(limit = 60): Promise<number> {
    const result = await this.runBatch({ batchSize: limit, rounds: 1 });
    return result.embedded;
  }

  /** 单材料回填：导入/重跑后异步触发 */
  async embedMaterial(materialId: string, limit = 200): Promise<number> {
    const ids = await this.pickIds(Math.min(limit, 60), materialId);
    if (ids.length === 0) return 0;

    const failed = new Map<string, string>();
    const embedded = await this.settle(ids, 0, failed);
    const succeeded = ids.filter((id: string) => !failed.has(id));
    await this.clearFailures(succeeded);
    await this.recordFailures(failed);
    return embedded;
  }

  /** 待生成向量的章节数 */
  async countMissing(): Promise<number> {
    const progress = await this.getProgress();
    return progress.total - progress.done;
  }

  /** 回填进度：总数 / 已完成 / 失败登记 / 待处理 */
  async getProgress(): Promise<EmbeddingProgress> {
    try {
      const counts: ProgressRow[] = await this.db.execute<ProgressRow>(sql`
        SELECT
          count(*) FILTER (
            WHERE nullif(trim(content), '') IS NOT NULL
          )::int AS "total",
          count(*) FILTER (
            WHERE nullif(trim(content), '') IS NOT NULL AND embedding IS NOT NULL
          )::int AS "done"
        FROM chunks
      `);
      const failures: FailureSummaryRow[] = await this.db.execute<FailureSummaryRow>(sql`
        SELECT count(*)::int AS "failed", max(last_error) AS "lastError"
        FROM embedding_failure
      `);

      const total = Number(counts[0]?.total ?? 0);
      const done = Number(counts[0]?.done ?? 0);
      const failed = Number(failures[0]?.failed ?? 0);
      const lastError = failures[0]?.lastError ?? null;

      return {
        total,
        done,
        failed,
        pending: Math.max(total - done - failed, 0),
        lastError,
      };
    } catch (error) {
      this.logger.warn(`embedding progress failed reason=${this.describe(error)}`);
      return { total: 0, done: 0, failed: 0, pending: 0, lastError: this.describe(error) };
    }
  }

  /** 跑若干轮：按 id 取批 → 单批失败则二分定位 → 失败写入登记表并退避 */
  async runBatch(options?: { batchSize?: number; rounds?: number }): Promise<EmbeddingRunResult> {
    const batchSize = Math.min(Math.max(options?.batchSize ?? DEFAULT_BATCH_SIZE, 1), 60);
    const rounds = Math.min(Math.max(options?.rounds ?? DEFAULT_ROUNDS, 1), 5);

    let embedded = 0;
    let failedThisRound = 0;
    let attempts = 0;

    for (let round = 0; round < rounds; round += 1) {
      const ids = await this.pickIds(batchSize);
      if (ids.length === 0) break;

      attempts += 1;
      const failed = new Map<string, string>();
      embedded += await this.settle(ids, 0, failed);
      failedThisRound += failed.size;

      const succeeded = ids.filter((id: string) => !failed.has(id));
      await this.clearFailures(succeeded);
      await this.recordFailures(failed);

      if (round < rounds - 1) await this.pause(ROUND_PAUSE_MS);
    }

    const progress = await this.getProgress();
    return { ...progress, embedded, failedThisRound, attempts };
  }

  /** 清空失败登记，让失败章节立即可以重试 */
  async retryFailed(): Promise<{ cleared: number }> {
    const rows: IdRow[] = await this.db.execute<IdRow>(sql`
      DELETE FROM embedding_failure
      RETURNING chunk_id AS "id"
    `);
    return { cleared: rows.length };
  }

  /** 取待处理章节 id：排除未到退避时间的失败项 */
  private async pickIds(limit: number, materialId?: string | null): Promise<string[]> {
    const scope: SQL = materialId ? sql` AND c.material_id = ${materialId}::uuid` : sql``;
    const rows: IdRow[] = await this.db.execute<IdRow>(sql`
      SELECT c.id AS "id"
      FROM chunks c
      LEFT JOIN embedding_failure f ON f.chunk_id = c.id
      WHERE c.embedding IS NULL
        AND nullif(trim(c.content), '') IS NOT NULL
        AND (f.chunk_id IS NULL OR f.next_retry_at <= CURRENT_TIMESTAMP)${scope}
      ORDER BY c.id
      LIMIT ${limit}
    `);
    return rows.map((row: IdRow) => row.id);
  }

  /** 对指定 id 生成向量，返回真正写入的行数 */
  private async embedIds(ids: string[]): Promise<number> {
    if (ids.length === 0) return 0;

    const idList: SQL = sql.join(ids.map((id: string): SQL => sql`${id}::uuid`), sql`, `);
    const computed: Array<{ id: string; emb: string }> = await this.db.execute(
      sql`
        SELECT id, rds_ai.ai_embed(content)::text AS emb
        FROM chunks
        WHERE id IN (${idList})
          AND embedding IS NULL
          AND nullif(trim(content), '') IS NOT NULL
      `,
    );
    if (computed.length === 0) return 0;

    const values: SQL = sql.join(
      computed.map(
        (row: { id: string; emb: string }): SQL =>
          sql`(${row.id}::uuid, ${row.emb}::vector)`,
      ),
      sql`, `,
    );

    const rows: IdRow[] = await this.db.execute<IdRow>(sql`
      UPDATE chunks c
      SET embedding = x.emb
      FROM (VALUES ${values}) AS x(id, emb)
      WHERE c.id = x.id
      RETURNING c.id AS "id"
    `);
    return rows.length;
  }

  /** 单批失败即二分重试，最终定位到单条并记录失败原因 */
  private async settle(ids: string[], depth: number, failed: Map<string, string>): Promise<number> {
    try {
      return await this.embedIds(ids);
    } catch (error) {
      const message = this.describe(error);
      if (ids.length === 1 || depth >= MAX_SPLIT_DEPTH) {
        ids.forEach((id: string) => failed.set(id, message));
        this.logger.warn(`embedding failed ids=${ids.length} depth=${depth} reason=${message}`);
        return 0;
      }

      await this.pause(SPLIT_PAUSE_MS);
      const mid = Math.ceil(ids.length / 2);
      const head = await this.settle(ids.slice(0, mid), depth + 1, failed);
      const tail = await this.settle(ids.slice(mid), depth + 1, failed);
      return head + tail;
    }
  }

  /** 清掉成功章节的历史失败登记 */
  private async clearFailures(ids: string[]): Promise<void> {
    if (ids.length === 0) return;
    const idList: SQL = sql.join(ids.map((id: string): SQL => sql`${id}::uuid`), sql`, `);
    await this.db.execute(sql`
      DELETE FROM embedding_failure WHERE chunk_id IN (${idList})
    `);
  }

  /** 失败章节写入登记表，按次数指数退避 */
  private async recordFailures(failed: Map<string, string>): Promise<void> {
    for (const [id, message] of failed) {
      try {
        await this.db.execute(sql`
          INSERT INTO embedding_failure (chunk_id, attempts, last_error, next_retry_at)
          VALUES (
            ${id}::uuid,
            1,
            ${message.slice(0, MAX_ERROR_LENGTH)},
            CURRENT_TIMESTAMP + make_interval(secs => ${INITIAL_BACKOFF_SECONDS}::double precision)
          )
          ON CONFLICT (chunk_id) DO UPDATE SET
            attempts = embedding_failure.attempts + 1,
            last_error = EXCLUDED.last_error,
            next_retry_at = CURRENT_TIMESTAMP + make_interval(
              secs => least(
                power(2, embedding_failure.attempts + 1) * ${INITIAL_BACKOFF_SECONDS},
                ${MAX_BACKOFF_SECONDS}
              )::double precision
            ),
            _updated_at = CURRENT_TIMESTAMP
        `);
      } catch (error) {
        this.logger.warn(`record embedding failure failed id=${id} reason=${this.describe(error)}`);
      }
    }
  }

  private async pause(ms: number): Promise<void> {
    await new Promise<void>((resolve: () => void) => {
      setTimeout(resolve, ms);
    });
  }

  private describe(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
  }
}
