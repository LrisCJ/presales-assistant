import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { approveFaqDraft, discardFaqDraft, listFaqDrafts } from '@/api';
import FaqDraftEditDialog from '@/components/faq/FaqDraftEditDialog';
import {
  CONFIDENCE_LEVEL_LABELS,
  EVIDENCE_KIND_LABELS,
  VERIFICATION_QUESTION_TYPE_LABELS,
  type EvidenceItem,
  type FaqDraft,
} from '@/types';

const PAGE_SIZE = 10;
const ANSWER_PREVIEW_CHARS = 220;

const formatTime = (iso: string): string =>
  new Date(iso).toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });

const formatEvidence = (evidence: EvidenceItem[]): string => {
  if (evidence.length === 0) return '无可用依据';
  return evidence
    .slice(0, 3)
    .map((item: EvidenceItem) => `${EVIDENCE_KIND_LABELS[item.kind]}：${item.label}`)
    .join('；');
};

interface FaqDraftListProps {
  refreshToken: number;
  onChanged: () => void;
}

const FaqDraftList = ({ refreshToken, onChanged }: FaqDraftListProps) => {
  const [items, setItems] = useState<FaqDraft[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [initialLoaded, setInitialLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [editingDraft, setEditingDraft] = useState<FaqDraft | null>(null);

  const fetchDrafts = useCallback(async (): Promise<void> => {
    setLoading(true);
    setError(null);
    try {
      const result = await listFaqDrafts({ page, pageSize: PAGE_SIZE });
      setItems(result.items);
      setTotal(result.total);
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载 FAQ 草稿失败');
    } finally {
      setLoading(false);
      setInitialLoaded(true);
    }
  }, [page]);

  useEffect(() => {
    void fetchDrafts();
  }, [fetchDrafts, refreshToken]);

  const handleApprove = useCallback(
    async (draft: FaqDraft) => {
      setPendingId(draft.id);
      setError(null);
      try {
        await approveFaqDraft(draft.id);
        toast.success('已通过，草稿已写入 FAQ 库');
        onChanged();
      } catch (err) {
        setError(err instanceof Error ? err.message : '审核失败');
      } finally {
        setPendingId(null);
      }
    },
    [onChanged],
  );

  const handleDiscard = useCallback(
    async (draft: FaqDraft) => {
      setPendingId(draft.id);
      setError(null);
      try {
        await discardFaqDraft(draft.id);
        toast.success('已丢弃该草稿');
        onChanged();
      } catch (err) {
        setError(err instanceof Error ? err.message : '丢弃失败');
      } finally {
        setPendingId(null);
      }
    },
    [onChanged],
  );

  const handleDraftSaved = useCallback(() => {
    toast.success('草稿已更新');
    setEditingDraft(null);
    onChanged();
  }, [onChanged]);

  if (loading && !initialLoaded) {
    return (
      <div className="qa-list" aria-hidden="true">
        {[0, 1].map((key: number) => (
          <div className="qa-item" key={key}>
            <div className="skeleton-bar" style={{ width: '40%' }} />
            <div className="skeleton-bar" style={{ width: '85%' }} />
            <div className="skeleton-bar" style={{ width: '30%' }} />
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
            void fetchDrafts();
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
        <div className="empty-state-text">暂无待审草稿</div>
        <div className="empty-state-hint">
          高置信度的问答会自动沉淀为草稿，需要人工审核通过后才会进入 FAQ 库并参与命中。
        </div>
      </div>
    );
  }

  const maxPage = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div>
      <div className="qa-list">
        {items.map((draft: FaqDraft) => (
          <div className="qa-item" key={draft.id}>
            <div className="qa-item-header">
              <span className="badge badge-pending">待审核草稿</span>
              <span className="qa-item-question">{draft.question}</span>
            </div>

            <div className="faq-draft-badges">
              <span className={`verification-badge confidence-${draft.confidence}`}>
                置信度 {CONFIDENCE_LEVEL_LABELS[draft.confidence]}
              </span>
              <span className={`verification-badge type-${draft.questionType}`}>
                {VERIFICATION_QUESTION_TYPE_LABELS[draft.questionType]}
              </span>
            </div>

            <div className="faq-draft-answer">
              {draft.answer.length > ANSWER_PREVIEW_CHARS
                ? `${draft.answer.slice(0, ANSWER_PREVIEW_CHARS)}…`
                : draft.answer}
            </div>

            <div className="faq-draft-evidence">依据：{formatEvidence(draft.evidence)}</div>

            <div className="qa-item-footer">
              <span>{formatTime(draft.createdAt)}</span>
              <div className="qa-item-actions">
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setEditingDraft(draft)}
                >
                  编辑
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={pendingId !== null}
                  onClick={() => {
                    void handleApprove(draft);
                  }}
                >
                  {pendingId === draft.id ? '处理中…' : '通过并写入 FAQ'}
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={pendingId !== null}
                  onClick={() => {
                    void handleDiscard(draft);
                  }}
                >
                  丢弃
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

      {editingDraft && (
        <FaqDraftEditDialog
          draft={editingDraft}
          onClose={() => setEditingDraft(null)}
          onSaved={handleDraftSaved}
        />
      )}
    </div>
  );
};

export default FaqDraftList;
