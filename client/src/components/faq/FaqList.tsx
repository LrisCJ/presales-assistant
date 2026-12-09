import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { FaqItem, FaqStatus } from '@/types';
import { FAQ_STATUS_LABELS } from '@/types';
import { listFaq } from '@/api';
import { UserDisplay } from '@/components/business-ui/user-display';

const PAGE_SIZE = 10;

const STATUS_BADGE_CLASS: Record<FaqStatus, string> = {
  pending: 'badge badge-pending',
  approved: 'badge badge-ready',
  rejected: 'badge badge-failed',
};

const formatTime = (iso: string): string =>
  new Date(iso).toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });

interface FaqListProps {
  status?: FaqStatus;
  refreshToken: number;
  reviewingId: string | null;
  onEdit: (item: FaqItem) => void;
  onApprove: (item: FaqItem) => void;
  onReject: (item: FaqItem) => void;
  onDelete: (item: FaqItem) => void;
  onViewSource: (item: FaqItem) => void;
}

const FaqList = ({
  status,
  refreshToken,
  reviewingId,
  onEdit,
  onApprove,
  onReject,
  onDelete,
  onViewSource,
}: FaqListProps) => {
  const [items, setItems] = useState<FaqItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [initialLoaded, setInitialLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchFaq = useCallback(async (): Promise<void> => {
    setLoading(true);
    setError(null);
    try {
      const result = await listFaq({ page, pageSize: PAGE_SIZE, status });
      setItems(result.items);
      setTotal(result.total);
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载 FAQ 列表失败');
    } finally {
      setLoading(false);
      setInitialLoaded(true);
    }
  }, [page, status]);

  useEffect(() => {
    setPage(1);
  }, [status]);

  useEffect(() => {
    void fetchFaq();
  }, [fetchFaq, refreshToken]);

  const maxPage = Math.max(1, Math.ceil(total / PAGE_SIZE));

  if (loading && !initialLoaded) {
    return (
      <div className="qa-list" aria-hidden="true">
        {[0, 1, 2].map((key: number) => (
          <div className="qa-item" key={key}>
            <div className="skeleton-bar" style={{ width: '35%' }} />
            <div className="skeleton-bar" style={{ width: '90%' }} />
            <div className="skeleton-bar" style={{ width: '45%' }} />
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
            void fetchFaq();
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
        <div className="empty-state-text">暂无 FAQ</div>
        <div className="empty-state-hint">
          从「评分分析」或「问答历史」中把好的问答收录为 FAQ，审核通过后即可直接命中。
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="qa-list">
        {items.map((item: FaqItem) => (
          <div className="qa-item" key={item.id}>
            <div className="qa-item-header">
              <span className={STATUS_BADGE_CLASS[item.status]}>
                {FAQ_STATUS_LABELS[item.status]}
              </span>
              <span className="qa-item-question">{item.question}</span>
            </div>
            <div className="qa-item-answer">{item.answer}</div>

            {item.conflictCount > 0 && (
              <Link
                to="/knowledge/consistency"
                className="mt-2 inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2 py-1 text-xs text-amber-800 transition-colors hover:border-amber-400 hover:underline"
              >
                与资料库冲突 {item.conflictCount} 项 · 去审核
              </Link>
            )}

            {item.status === 'rejected' && item.reviewNote && (
              <div className="faq-review-note">驳回意见：{item.reviewNote}</div>
            )}

            <div className="qa-item-people">
              <span>提交：</span>
              {item.createdBy ? (
                <UserDisplay value={[item.createdBy]} size="small" />
              ) : (
                <span>未知</span>
              )}
              <span>· 审核：</span>
              {item.status === 'pending' ? (
                <span>待审核</span>
              ) : item.reviewedBy ? (
                <UserDisplay value={[item.reviewedBy]} size="small" />
              ) : (
                <span>未知</span>
              )}
            </div>

            <div className="qa-item-footer">
              <span>{formatTime(item.createdAt)}</span>
              <span>· 关键词：{item.keywords || '未设置'}</span>
              <div className="qa-item-actions">
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => onEdit(item)}
                >
                  编辑
                </button>
                {item.status !== 'approved' && (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={reviewingId !== null}
                    onClick={() => onApprove(item)}
                  >
                    {reviewingId === item.id ? '审核中…' : '审核通过'}
                  </button>
                )}
                {item.status !== 'rejected' && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => onReject(item)}
                  >
                    驳回
                  </button>
                )}
                {item.sourceSessionId && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => onViewSource(item)}
                  >
                    来源会话
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => onDelete(item)}
                >
                  删除
                </button>
              </div>
            </div>
          </div>
        ))}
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

export default FaqList;
