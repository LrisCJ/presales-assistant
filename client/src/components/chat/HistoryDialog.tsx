import { useState, useEffect, useCallback } from 'react';
import { ThumbsDown, ThumbsUp } from 'lucide-react';
import { toast } from 'sonner';
import type { FeedbackType, QaHistoryItem } from '@/types';
import { getHistory, sendFeedback } from '@/api';
import FaqFormDialog from '@/components/faq/FaqFormDialog';
import ScoreBadge from '@/components/scoring/ScoreBadge';

interface HistoryDialogProps {
  onClose: () => void;
}

const HISTORY_PAGE_SIZE = 20;

const formatTime = (iso: string): string =>
  new Date(iso).toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });

const skeletonRowStyle = {
  border: '1px solid var(--app-color-border)',
  borderRadius: 'var(--app-radius-md)',
  padding: 'var(--app-space-md)',
  display: 'flex',
  flexDirection: 'column' as const,
  gap: 'var(--app-space-sm)',
};

const skeletonBarStyle = (width: string) => ({
  height: 12,
  width,
  borderRadius: 'var(--app-radius-sm)',
  background: 'var(--app-color-bg-alt)',
});

const HistoryDialog = ({ onClose }: HistoryDialogProps) => {
  const [items, setItems] = useState<QaHistoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedbackPendingId, setFeedbackPendingId] = useState<string | null>(null);
  const [collecting, setCollecting] = useState<QaHistoryItem | null>(null);

  const fetchHistory = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await getHistory({ page: 1, pageSize: HISTORY_PAGE_SIZE });
      setItems(result.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载问答历史失败');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchHistory();
  }, [fetchHistory]);

  const handleFeedback = useCallback(
    async (item: QaHistoryItem, feedback: FeedbackType) => {
      setFeedbackPendingId(item.id);
      setError(null);
      try {
        const result = await sendFeedback(item.id, feedback);
        setItems((prev: QaHistoryItem[]) =>
          prev.map((row: QaHistoryItem) =>
            row.id === item.id
              ? {
                  ...row,
                  feedback,
                  score: result.score,
                  scoreBreakdown: result.scoreBreakdown,
                }
              : row,
          ),
        );
      } catch (err) {
        setError(err instanceof Error ? err.message : '反馈提交失败');
      } finally {
        setFeedbackPendingId(null);
      }
    },
    [],
  );

  const handleFaqSaved = useCallback(() => {
    toast.success('已提交 FAQ 收录，待人工审核');
    setCollecting(null);
  }, []);

  useEffect(() => {
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [onClose]);

  return (
    <div
      className="modal-overlay"
      onClick={(e: React.MouseEvent<HTMLDivElement>) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal" role="dialog" aria-modal="true" aria-label="问答历史">
        <div className="modal-header">
          <div className="modal-title">问答历史</div>
          <button
            type="button"
            className="modal-close"
            onClick={onClose}
            aria-label="关闭问答历史"
          >
            ×
          </button>
        </div>

        <div className="modal-body">
          {loading && (
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 'var(--app-space-md)',
              }}
              aria-hidden="true"
            >
              {[0, 1, 2].map((key: number) => (
                <div key={key} style={skeletonRowStyle}>
                  <div style={skeletonBarStyle('45%')} />
                  <div style={skeletonBarStyle('90%')} />
                  <div style={skeletonBarStyle('70%')} />
                  <div style={skeletonBarStyle('30%')} />
                </div>
              ))}
            </div>
          )}

          {!loading && error && (
            <div className="error-banner">
              <span>⚠</span>
              <span>{error}</span>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  void fetchHistory();
                }}
              >
                重试
              </button>
            </div>
          )}

          {!loading && !error && items.length === 0 && (
            <div className="empty-state">
              <div className="empty-state-icon">🕘</div>
              <div className="empty-state-text">暂无问答记录</div>
            </div>
          )}

          {!loading && !error && items.length > 0 && (
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 'var(--app-space-md)',
              }}
            >
              {items.map((item: QaHistoryItem) => (
                <div key={item.id} style={skeletonRowStyle}>
                  <div
                    style={{
                      fontSize: 13,
                      fontWeight: 600,
                      color: 'var(--app-color-text)',
                    }}
                  >
                    {item.question}
                  </div>
                  <div
                    style={{
                      fontSize: 13,
                      lineHeight: 1.6,
                      color: 'var(--app-color-text-secondary)',
                      display: '-webkit-box',
                      WebkitLineClamp: 3,
                      WebkitBoxOrient: 'vertical',
                      overflow: 'hidden',
                    }}
                  >
                    {item.answer}
                  </div>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 'var(--app-space-sm)',
                      fontSize: 12,
                      color: 'var(--app-color-text-muted)',
                    }}
                  >
                    <ScoreBadge score={item.score} />
                    <span>{formatTime(item.createdAt)}</span>
                    <span>· {item.isGrounded ? '有依据' : '未找到依据'}</span>
                    <div style={{ marginLeft: 'auto', display: 'flex', gap: 2 }}>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => setCollecting(item)}
                      >
                        收录为FAQ
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-icon"
                        aria-label={`标记问题“${item.question}”的回答有帮助`}
                        aria-pressed={item.feedback === 'positive'}
                        disabled={feedbackPendingId === item.id}
                        onClick={() => {
                          void handleFeedback(item, 'positive');
                        }}
                      >
                        <ThumbsUp size={14} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-icon"
                        aria-label={`标记问题“${item.question}”的回答没有帮助`}
                        aria-pressed={item.feedback === 'negative'}
                        disabled={feedbackPendingId === item.id}
                        onClick={() => {
                          void handleFeedback(item, 'negative');
                        }}
                      >
                        <ThumbsDown size={14} />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="modal-footer">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            关闭
          </button>
        </div>
      </div>

      {collecting && (
        <FaqFormDialog
          mode="create"
          initialQuestion={collecting.question}
          initialAnswer={collecting.answer}
          sourceSessionId={collecting.sessionId}
          onClose={() => setCollecting(null)}
          onSaved={handleFaqSaved}
        />
      )}
    </div>
  );
};

export default HistoryDialog;
