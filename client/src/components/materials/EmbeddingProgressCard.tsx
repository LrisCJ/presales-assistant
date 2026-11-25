import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';

import type { EmbeddingProgress } from '@shared/api.interface';
import {
  getEmbeddingProgress,
  retryFailedEmbeddings,
  runEmbeddingBackfill,
} from '@/api';

const EmbeddingProgressCard = () => {
  const [progress, setProgress] = useState<EmbeddingProgress | null>(null);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (): Promise<void> => {
    try {
      const next = await getEmbeddingProgress();
      setProgress(next);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载向量回填进度失败');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleRun = useCallback(async (): Promise<void> => {
    setRunning(true);
    try {
      const result = await runEmbeddingBackfill({ batchSize: 25, rounds: 2 });
      setProgress(result);
      setError(null);
      if (result.embedded > 0) {
        toast.success(
          `补齐 ${result.embedded} 个章节，进度 ${result.done}/${result.total}`,
        );
      } else if (result.pending === 0 && result.failed === 0) {
        toast.success('全部章节已完成向量化');
      } else {
        toast.error(
          `本轮未补齐，仍有 ${result.pending + result.failed} 个章节待处理`,
        );
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : '向量回填失败';
      setError(message);
      toast.error(message);
    } finally {
      setRunning(false);
    }
  }, []);

  const handleRetryFailed = useCallback(async (): Promise<void> => {
    setRunning(true);
    try {
      const { cleared } = await retryFailedEmbeddings();
      toast.success(`已清空 ${cleared} 条失败登记，可再次运行回填`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : '重试失败章节失败');
    } finally {
      setRunning(false);
    }
  }, [load]);

  const percent =
    progress && progress.total > 0
      ? Math.round((progress.done / progress.total) * 100)
      : 0;

  return (
    <div className="card" style={{ padding: 'var(--app-space-lg)' }}>
      <div className="embed-head">
        <div>
          <h3 style={{ fontSize: 16, fontWeight: 600 }}>向量索引</h3>
          <div className="text-muted" style={{ fontSize: 13, marginTop: 2 }}>
            章节向量化进度，未完成的章节不会进入语义检索
          </div>
        </div>
        <div className="embed-actions">
          {progress && progress.failed > 0 && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={handleRetryFailed}
              disabled={running}
            >
              重试失败（{progress.failed}）
            </button>
          )}
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={handleRun}
            disabled={running || loading}
          >
            {running ? '回填中…' : '运行回填'}
          </button>
        </div>
      </div>

      {loading ? (
        <div className="loading-dots" style={{ fontSize: 18 }}>
          <span />
          <span />
          <span />
        </div>
      ) : error && !progress ? (
        <div className="embed-stats">
          <span className="embed-failed">{error}</span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={load}>
            重试
          </button>
        </div>
      ) : progress ? (
        <>
          <div
            className="embed-progress"
            role="progressbar"
            aria-label="章节向量化进度"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent}
          >
            <div
              className="embed-progress-fill"
              style={{ width: `${percent}%` }}
            />
          </div>
          <div className="embed-stats">
            <span>
              <strong>{progress.done}</strong> / {progress.total} 已完成（{percent}%）
            </span>
            <span>待处理 {progress.pending}</span>
            <span className={progress.failed > 0 ? 'embed-failed' : undefined}>
              失败 {progress.failed}
            </span>
          </div>
          {progress.failed > 0 && progress.lastError && (
            <div className="embed-hint">最近错误：{progress.lastError}</div>
          )}
        </>
      ) : null}
    </div>
  );
};

export default EmbeddingProgressCard;
