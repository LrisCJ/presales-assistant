import { useCallback, useEffect, useState } from 'react';
import type { FaqItem, QaHistoryItem } from '@/types';
import { getFaqSource } from '@/api';

interface FaqSourceDialogProps {
  faq: FaqItem;
  onClose: () => void;
}

const formatTime = (iso: string): string =>
  new Date(iso).toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });

const FaqSourceDialog = ({ faq, onClose }: FaqSourceDialogProps) => {
  const [items, setItems] = useState<QaHistoryItem[]>([]);
  const [sessionId, setSessionId] = useState(faq.sourceSessionId ?? '');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchSource = useCallback(async (): Promise<void> => {
    setLoading(true);
    setError(null);
    try {
      const result = await getFaqSource(faq.id);
      setItems(result.items);
      setSessionId(result.sessionId);
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载来源会话失败');
    } finally {
      setLoading(false);
    }
  }, [faq.id]);

  useEffect(() => {
    void fetchSource();
  }, [fetchSource]);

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
      <div className="modal" role="dialog" aria-modal="true" aria-label="来源会话">
        <div className="modal-header">
          <div className="modal-title">来源会话</div>
          <button
            type="button"
            className="modal-close"
            onClick={onClose}
            aria-label="关闭来源会话"
          >
            ×
          </button>
        </div>

        <div className="modal-body">
          {sessionId && (
            <div className="faq-source-session">会话 ID：{sessionId}</div>
          )}

          {loading && (
            <div className="qa-list" aria-hidden="true">
              {[0, 1, 2].map((key: number) => (
                <div className="qa-item" key={key}>
                  <div className="skeleton-bar" style={{ width: '60%' }} />
                  <div className="skeleton-bar" style={{ width: '90%' }} />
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
                  void fetchSource();
                }}
              >
                重试
              </button>
            </div>
          )}

          {!loading && !error && items.length === 0 && (
            <div className="empty-state">
              <div className="empty-state-text">该会话暂无问答记录</div>
            </div>
          )}

          {!loading && !error && items.length > 0 && (
            <div className="qa-list">
              {items.map((item: QaHistoryItem) => (
                <div className="qa-item" key={item.id}>
                  <div className="qa-item-question">{item.question}</div>
                  <div className="qa-item-answer">{item.answer}</div>
                  <div className="qa-item-footer">
                    <span>{formatTime(item.createdAt)}</span>
                    <span>· 评分 {Math.round(item.score)}</span>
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
    </div>
  );
};

export default FaqSourceDialog;
