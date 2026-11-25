import { useCallback, useEffect, useState } from 'react';
import type { OptimizationDraft } from '@/types';
import { updateDraft } from '@/api';

interface DraftEditDialogProps {
  draft: OptimizationDraft;
  onClose: () => void;
  onSaved: (draft: OptimizationDraft) => void;
}

const DraftEditDialog = ({ draft, onClose, onSaved }: DraftEditDialogProps) => {
  const [standardAnswer, setStandardAnswer] = useState(draft.standardAnswer);
  const [reason, setReason] = useState(draft.reason ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [onClose]);

  const handleSave = useCallback(async () => {
    const trimmed = standardAnswer.trim();
    if (!trimmed) {
      setError('标准答案不能为空');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const saved = await updateDraft(draft.id, {
        standardAnswer: trimmed,
        reason: reason.trim(),
      });
      onSaved(saved);
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存优化草稿失败');
    } finally {
      setSaving(false);
    }
  }, [draft.id, standardAnswer, reason, onSaved]);

  return (
    <div
      className="modal-overlay"
      onClick={(e: React.MouseEvent<HTMLDivElement>) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal" role="dialog" aria-modal="true" aria-label="编辑优化草稿">
        <div className="modal-header">
          <div className="modal-title">编辑优化草稿</div>
          <button
            type="button"
            className="modal-close"
            onClick={onClose}
            aria-label="关闭编辑草稿"
          >
            ×
          </button>
        </div>

        <div className="modal-body">
          <div className="draft-edit-field">
            <span className="link-form-label">问题</span>
            <div className="draft-edit-question">{draft.question}</div>
          </div>

          <div className="draft-edit-field">
            <label className="link-form-label" htmlFor="draft-standard-answer">
              标准答案
            </label>
            <textarea
              id="draft-standard-answer"
              className="textarea"
              value={standardAnswer}
              onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) =>
                setStandardAnswer(e.target.value)
              }
              rows={12}
              aria-label="标准答案"
            />
          </div>

          <div className="draft-edit-field">
            <label className="link-form-label" htmlFor="draft-reason">
              优化原因
            </label>
            <textarea
              id="draft-reason"
              className="textarea"
              value={reason}
              onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setReason(e.target.value)}
              rows={3}
              aria-label="优化原因"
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
            className="btn btn-primary"
            onClick={handleSave}
            disabled={saving}
          >
            {saving ? '保存中…' : '保存'}
          </button>
        </div>
      </div>
    </div>
  );
};

export default DraftEditDialog;
