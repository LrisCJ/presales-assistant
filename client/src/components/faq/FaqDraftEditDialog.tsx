import { useCallback, useEffect, useState } from 'react';
import type { FaqDraft } from '@/types';
import { updateFaqDraft } from '@/api';

interface FaqDraftEditDialogProps {
  draft: FaqDraft;
  onClose: () => void;
  onSaved: (draft: FaqDraft) => void;
}

const FaqDraftEditDialog = ({ draft, onClose, onSaved }: FaqDraftEditDialogProps) => {
  const [question, setQuestion] = useState(draft.question);
  const [answer, setAnswer] = useState(draft.answer);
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
    const trimmedQuestion = question.trim();
    const trimmedAnswer = answer.trim();

    if (trimmedQuestion.length < 2) {
      setError('标准问题至少 2 个字符');
      return;
    }
    if (!trimmedAnswer) {
      setError('标准答案不能为空');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const saved = await updateFaqDraft(draft.id, {
        question: trimmedQuestion,
        answer: trimmedAnswer,
      });
      onSaved(saved);
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存失败，请重试');
    } finally {
      setSaving(false);
    }
  }, [draft.id, question, answer, onSaved]);

  return (
    <div
      className="modal-overlay"
      onClick={(e: React.MouseEvent<HTMLDivElement>) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal" role="dialog" aria-modal="true" aria-label="编辑 FAQ 草稿">
        <div className="modal-header">
          <div className="modal-title">编辑 FAQ 草稿</div>
          <button
            type="button"
            className="modal-close"
            onClick={onClose}
            aria-label="关闭编辑 FAQ 草稿"
          >
            ×
          </button>
        </div>

        <div className="modal-body">
          <div className="link-form-field">
            <label className="link-form-label" htmlFor="faq-draft-question">
              标准问题
            </label>
            <input
              id="faq-draft-question"
              className="input"
              value={question}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                setQuestion(e.target.value)
              }
              aria-label="草稿标准问题"
            />
          </div>

          <div className="link-form-field">
            <label className="link-form-label" htmlFor="faq-draft-answer">
              标准答案
            </label>
            <textarea
              id="faq-draft-answer"
              className="textarea"
              value={answer}
              onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) =>
                setAnswer(e.target.value)
              }
              rows={12}
              aria-label="草稿标准答案"
            />
          </div>

          <div className="faq-form-hint">
            保存只修改草稿内容；仍需点击「通过并写入 FAQ」才会进入 FAQ 库并参与命中。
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
            {saving ? '提交中…' : '保存'}
          </button>
        </div>
      </div>
    </div>
  );
};

export default FaqDraftEditDialog;
