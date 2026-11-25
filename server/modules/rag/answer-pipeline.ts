import {
  ANSWER_STAGE_LABELS,
  type AnswerStageKey,
  type AnswerStageStatus,
  type AnswerStageTrace,
} from '@shared/api.interface';

const EMPTY_DURATION = 0;

/**
 * 采集流水线每个阶段的执行结果：耗时、成功/失败/跳过与摘要。
 * 阶段异常时先记录失败再抛出，调用方决定是否降级继续。
 */
export class StageTraceCollector {
  private readonly stages: AnswerStageTrace[] = [];

  async run<T>(
    key: AnswerStageKey,
    action: () => Promise<T>,
    describe: (value: T) => string,
  ): Promise<T> {
    const startedAt = Date.now();
    try {
      const value = await action();
      this.record(key, 'success', Date.now() - startedAt, describe(value));
      return value;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.record(key, 'failed', Date.now() - startedAt, '阶段执行失败', message);
      throw error;
    }
  }

  runSync<T>(key: AnswerStageKey, action: () => T, describe: (value: T) => string): T {
    const startedAt = Date.now();
    try {
      const value = action();
      this.record(key, 'success', Date.now() - startedAt, describe(value));
      return value;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.record(key, 'failed', Date.now() - startedAt, '阶段执行失败', message);
      throw error;
    }
  }

  record(
    key: AnswerStageKey,
    status: AnswerStageStatus,
    durationMs: number,
    detail: string,
    error: string | null = null,
  ): void {
    this.stages.push({
      key,
      label: ANSWER_STAGE_LABELS[key],
      status,
      durationMs,
      detail,
      error,
    });
  }

  skip(key: AnswerStageKey, detail: string): void {
    this.record(key, 'skipped', EMPTY_DURATION, detail);
  }

  toJSON(): AnswerStageTrace[] {
    return [...this.stages];
  }
}
