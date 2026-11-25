import { useCallback, useEffect, useState } from 'react';
import type { FaqItem } from '@/types';
import { createFaq, updateFaq } from '@/api';
import { suggestKeywords } from '@/utils/faq-keywords';

interface FaqFormDialogProps {
  mode: 'create' | 'edit';
  faqId?: string;
  initialQuestion: string;
  initialAnswer: string;
  initialKeywords?: string;
  sourceSessionId?: string | null;
  statusReset?: boolean;
  onClose: () => void;
  onSaved: (item: FaqItem) => void;
}

const FaqFormDialog = ({
  mode,
  faqId,
  initialQuestion,
  initialAnswer,
  initialKeywords,
  sourceSessionId,
  statusReset,
  onClose,
  onSaved,
}: FaqFormDialogProps) => {
  const [question, setQuestion] = useState(initialQuestion);
  const [keywords, setKeywords] = useState(
    initialKeywords ?? suggestKeywords(initialQuestion),
  );
  const [answer, setAnswer] = useState(initialAnswer);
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
      let saved: FaqItem;
      if (mode === 'edit') {
        if (!faqId) {
          setError('缺少 FAQ 标识');
          return;
        }
        saved = await updateFaq(faqId, {
          question: trimmedQuestion,
          keywords: keywords.trim(),
          answer: trimmedAnswer,
        });
      } else {
        saved = await createFaq({
          question: trimmedQuestion,
          keywords: keywords.trim(),
          answer: trimmedAnswer,
          sourceSessionId: sourceSessionId ?? undefined,
        });
      }
      onSaved(saved);
    } catch (err) {
      setError(err instanceof Error ? err.message : '提交失败，请重试');
    } finally {
      setSaving(false);
    }
  }, [mode, faqId, question, keywords, answer, sourceSessionId, onSaved]);

  const title = mode === 'create' ? '收录为 FAQ' : '编辑 FAQ';

  return (
    <div
      className="modal-overlay"
      onClick={(e: React.MouseEvent<HTMLDivElement>) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal" role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-header">
          <div className="modal-title">{title}</div>
          <button
            type="button"
            className="modal-close"
            onClick={onClose}
            aria-label={`关闭${title}`}
          >
            ×
          </button>
        </div>

        <div className="modal-body">
          <div className="link-form-field">
            <label className="link-form-label" htmlFor="faq-question">
              标准问题
            </label>
            <input
              id="faq-question"
              className="input"
              value={question}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                setQuestion(e.target.value)
              }
              aria-label="标准问题"
            />
          </div>

          <div className="link-form-field">
            <label className="link-form-label" htmlFor="faq-keywords">
              关键词（逗号分隔，用于相似匹配）
            </label>
            <input
              id="faq-keywords"
              className="input"
              value={keywords}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                setKeywords(e.target.value)
              }
              aria-label="关键词"
            />
          </div>

          <div className="link-form-field">
            <label className="link-form-label" htmlFor="faq-answer">
              标准答案
            </label>
            <textarea
              id="faq-answer"
              className="textarea"
              value={answer}
              onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) =>
                setAnswer(e.target.value)
              }
              rows={12}
              aria-label="标准答案"
            />
          </div>

          {statusReset && (
            <div className="faq-form-hint">保存后该 FAQ 状态将回到待审核，需重新审核通过。</div>
          )}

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
            {saving ? '提交中…' : mode === 'create' ? '提交审核' : '保存'}
          </button>
        </div>
      </div>
    </div>
  );
};

export default FaqFormDialog;
