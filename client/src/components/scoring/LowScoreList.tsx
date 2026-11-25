import { useCallback, useEffect, useState } from 'react';
import type { QaHistoryItem } from '@/types';
import { listLowScoreQa } from '@/api';
import ScoreBadge from './ScoreBadge';
import ScoreBreakdownView from './ScoreBreakdownView';

const PAGE_SIZE = 10;

interface LowScoreListProps {
  refreshToken: number;
  creatingQaId: string | null;
  onCreateDraft: (qa: QaHistoryItem) => void;
  onCollectFaq: (qa: QaHistoryItem) => void;
}

const formatTime = (iso: string): string =>
  new Date(iso).toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });

const LowScoreList = ({
  refreshToken,
  creatingQaId,
  onCreateDraft,
  onCollectFaq,
}: LowScoreListProps) => {
  const [items, setItems] = useState<QaHistoryItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [initialLoaded, setInitialLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const fetchLowScore = useCallback(async (): Promise<void> => {
    setLoading(true);
    setError(null);
    try {
      const result = await listLowScoreQa({ page, pageSize: PAGE_SIZE });
      setItems(result.items);
      setTotal(result.total);
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载低分问答失败');
    } finally {
      setLoading(false);
      setInitialLoaded(true);
    }
  }, [page]);

  useEffect(() => {
    void fetchLowScore();
  }, [fetchLowScore, refreshToken]);

  const maxPage = Math.max(1, Math.ceil(total / PAGE_SIZE));

  if (loading && !initialLoaded) {
    return (
      <div className="qa-list" aria-hidden="true">
        {[0, 1, 2].map((key: number) => (
          <div className="qa-item" key={key}>
            <div className="skeleton-bar" style={{ width: '55%' }} />
            <div className="skeleton-bar" style={{ width: '90%' }} />
            <div className="skeleton-bar" style={{ width: '35%' }} />
          </div>
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <div className="error-banner">
        <span>⚠</span>
        <span>{error}</span>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => {
            void fetchLowScore();
          }}
        >
          重试
        </button>
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="empty-state">
        <div className="empty-state-icon">📉</div>
        <div className="empty-state-text">暂无低分问答</div>
        <div className="empty-state-hint">
          低分问答指总分低于 60 的记录。历史问答可点上方「重评历史问答」补评分数。
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="qa-list">
        {items.map((item: QaHistoryItem) => {
          const expanded = expandedId === item.id;
          const creating = creatingQaId === item.id;

          return (
            <div className="qa-item" key={item.id}>
              <div className="qa-item-header">
                <ScoreBadge score={item.score} />
                <span className="qa-item-question">{item.question}</span>
              </div>
              <div className="qa-item-answer">{item.answer}</div>

              {expanded && (
                <ScoreBreakdownView score={item.score} breakdown={item.scoreBreakdown} />
              )}

              <div className="qa-item-footer">
                <span>{formatTime(item.createdAt)}</span>
                <span>· {item.isGrounded ? '有依据' : '未找到依据'}</span>
                <div className="qa-item-actions">
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    aria-expanded={expanded}
                    onClick={() => setExpandedId(expanded ? null : item.id)}
                  >
                    {expanded ? '收起明细' : '展开明细'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={creating || creatingQaId !== null}
                    onClick={() => onCreateDraft(item)}
                  >
                    {creating ? '生成中…' : '生成优化草稿'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => onCollectFaq(item)}
                  >
                    收录为FAQ
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="pagination">
        <button
          type="button"
          className="pagination-btn"
          disabled={page <= 1 || loading}
          onClick={() => setPage((prev: number) => Math.max(1, prev - 1))}
        >
          上一页
        </button>
        <span className="pagination-info">
          第 {page} / {maxPage} 页 · 共 {total} 条
        </span>
        <button
          type="button"
          className="pagination-btn"
          disabled={page >= maxPage || loading}
          onClick={() => setPage((prev: number) => prev + 1)}
        >
          下一页
        </button>
      </div>
    </div>
  );
};

export default LowScoreList;
