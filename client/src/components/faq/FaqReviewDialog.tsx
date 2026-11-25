import { useCallback, useEffect, useState } from 'react';
import type { FaqItem } from '@/types';
import { reviewFaq } from '@/api';

interface FaqReviewDialogProps {
  faq: FaqItem;
  onClose: () => void;
  onReviewed: (item: FaqItem) => void;
}

const FaqReviewDialog = ({ faq, onClose, onReviewed }: FaqReviewDialogProps) => {
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [onClose]);

  const handleReject = useCallback(async () => {
    const trimmed = note.trim();
    if (!trimmed) {
      setError('驳回时必须填写审核意见');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const updated = await reviewFaq(faq.id, { action: 'reject', note: trimmed });
      onReviewed(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : '驳回失败，请重试');
    } finally {
      setSaving(false);
    }
  }, [faq.id, note, onReviewed]);

  return (
    <div
      className="modal-overlay"
      onClick={(e: React.MouseEvent<HTMLDivElement>) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal" role="dialog" aria-modal="true" aria-label="驳回 FAQ">
        <div className="modal-header">
          <div className="modal-title">驳回 FAQ</div>
          <button
            type="button"
            className="modal-close"
            onClick={onClose}
            aria-label="关闭驳回弹窗"
          >
            ×
          </button>
        </div>

        <div className="modal-body">
          <div className="draft-edit-field">
            <span className="link-form-label">标准问题</span>
            <div className="draft-edit-question">{faq.question}</div>
          </div>

          <div className="link-form-field">
            <label className="link-form-label" htmlFor="faq-review-note">
              审核意见（必填）
            </label>
            <textarea
              id="faq-review-note"
              className="textarea"
              value={note}
              onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) =>
                setNote(e.target.value)
              }
              rows={4}
              aria-label="审核意见"
            />
          </div>

          {error && <div className="error-banner">{error}</div>}
        </div>

        <div className="modal-footer">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            取消
          </button>
          <button
            type="button"
            className="btn btn-danger"
            onClick={handleReject}
            disabled={saving}
          >
            {saving ? '提交中…' : '确认驳回'}
          </button>
        </div>
      </div>
    </div>
  );
};

export default FaqReviewDialog;
