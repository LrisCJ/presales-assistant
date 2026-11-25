import { useCallback, useEffect, useState } from 'react';
import type { QaFeedbackFilter, QaHistoryItem } from '@/types';
import { QA_FEEDBACK_FILTER_LABELS } from '@/types';
import { listQaFeedback } from '@/api';
import ScoreBadge from './ScoreBadge';
import ScoreBreakdownView from './ScoreBreakdownView';

const PAGE_SIZE = 10;

type FilterKey = QaFeedbackFilter | 'all';

const FILTER_OPTIONS: { key: FilterKey; label: string }[] = [
  { key: 'all', label: '全部' },
  { key: 'positive', label: QA_FEEDBACK_FILTER_LABELS.positive },
  { key: 'negative', label: QA_FEEDBACK_FILTER_LABELS.negative },
  { key: 'none', label: QA_FEEDBACK_FILTER_LABELS.none },
];

interface QaFeedbackListProps {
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

const feedbackLabel = (feedback: QaHistoryItem['feedback']): string =>
  feedback === 'positive' ? '已点赞' : feedback === 'negative' ? '已点踩' : '未反馈';

const QaFeedbackList = ({
  refreshToken,
  creatingQaId,
  onCreateDraft,
  onCollectFaq,
}: QaFeedbackListProps) => {
  const [filter, setFilter] = useState<FilterKey>('all');
  const [items, setItems] = useState<QaHistoryItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [initialLoaded, setInitialLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const fetchFeedback = useCallback(async (): Promise<void> => {
    setLoading(true);
    setError(null);
    try {
      const result = await listQaFeedback({
        page,
        pageSize: PAGE_SIZE,
        feedback: filter === 'all' ? undefined : filter,
      });
      setItems(result.items);
      setTotal(result.total);
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载问答反馈失败');
    } finally {
      setLoading(false);
      setInitialLoaded(true);
    }
  }, [page, filter]);

  useEffect(() => {
    void fetchFeedback();
  }, [fetchFeedback, refreshToken]);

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
            void fetchFeedback();
          }}
        >
          重试
        </button>
      </div>
    );
  }

  return (
    <div>
      <div className="link-form-tabs" role="group" aria-label="按反馈筛选问答">
        {FILTER_OPTIONS.map((option: { key: FilterKey; label: string }) => (
          <button
            key={option.key}
            type="button"
            className={`link-form-tab${filter === option.key ? ' active' : ''}`}
            aria-pressed={filter === option.key}
            onClick={() => {
              setFilter(option.key);
              setPage(1);
            }}
          >
            {option.label}
          </button>
        ))}
      </div>

      {items.length === 0 ? (
        <div className="empty-state">
          <div className="empty-state-text">暂无问答记录</div>
          <div className="empty-state-hint">
            在「智能问答」中提问后，问答记录会出现在这里，可从中收录优质问答为 FAQ。
          </div>
        </div>
      ) : (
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
                  <span>· {feedbackLabel(item.feedback)}</span>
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
      )}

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

export default QaFeedbackList;
