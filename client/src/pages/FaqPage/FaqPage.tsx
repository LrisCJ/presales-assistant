import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import type { FaqItem, FaqStatus } from '@/types';
import { deleteFaq, reviewFaq } from '@/api';
import {
  useConsistencySummary,
  useFaqConflictCheck,
} from '@/api/presales';
import FaqDraftList from '@/components/faq/FaqDraftList';
import FaqFormDialog from '@/components/faq/FaqFormDialog';
import FaqList from '@/components/faq/FaqList';
import FaqReviewDialog from '@/components/faq/FaqReviewDialog';
import FaqSourceDialog from '@/components/faq/FaqSourceDialog';

type TabKey = 'all' | FaqStatus;

const TABS: { key: TabKey; label: string }[] = [
  { key: 'all', label: '全部' },
  { key: 'pending', label: '待审核' },
  { key: 'approved', label: '已通过' },
  { key: 'rejected', label: '已驳回' },
];

const FaqPage = () => {
  const [tab, setTab] = useState<TabKey>('pending');
  const [refreshToken, setRefreshToken] = useState(0);
  const [editing, setEditing] = useState<FaqItem | null>(null);
  const [rejecting, setRejecting] = useState<FaqItem | null>(null);
  const [viewingSource, setViewingSource] = useState<FaqItem | null>(null);
  const [deleting, setDeleting] = useState<FaqItem | null>(null);
  const [approvingId, setApprovingId] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const refreshTimer = useRef<number | null>(null);
  const { data: consistencySummary } = useConsistencySummary();
  const conflictCheck = useFaqConflictCheck();

  useEffect(
    () => () => {
      if (refreshTimer.current) window.clearTimeout(refreshTimer.current);
    },
    [],
  );

  const refreshAll = useCallback(() => {
    setRefreshToken((prev: number) => prev + 1);
  }, []);

  /** 冲突检测在保存后异步进行，稍等再刷新列表让提示出现 */
  const scheduleRefresh = useCallback(() => {
    if (refreshTimer.current) window.clearTimeout(refreshTimer.current);
    refreshTimer.current = window.setTimeout(refreshAll, 6000);
  }, [refreshAll]);

  const handleCheckConflicts = useCallback(async () => {
    setError(null);
    try {
      const result = await conflictCheck.mutateAsync(undefined);
      const filledText: string =
        result.autoFilled > 0
          ? `，并把 ${result.autoFilled} 项资料库没有的参数补进资料`
          : '';
      if (result.checked === 0) {
        toast.info('没有可比对的 FAQ：回答里没有提到已录入资料的产品');
      } else if (result.conflicts.length === 0) {
        toast.success(`已核对 ${result.checked} 条 FAQ${filledText}`);
      } else {
        toast.warning(
          `发现 ${result.conflicts.length} 处与资料库不一致，已列入待审核${filledText}`,
        );
      }
      refreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : '检测失败，请稍后重试');
    }
  }, [conflictCheck, refreshAll]);

  const handleApprove = useCallback(
    async (item: FaqItem) => {
      setApprovingId(item.id);
      setError(null);
      try {
        await reviewFaq(item.id, { action: 'approve' });
        toast.success('已审核通过，之后相似问题会直接返回该标准答案');
        refreshAll();
      } catch (err) {
        setError(err instanceof Error ? err.message : '审核失败');
      } finally {
        setApprovingId(null);
      }
    },
    [refreshAll],
  );

  const handleDelete = useCallback(async () => {
    if (!deleting) return;
    setRemoving(true);
    setError(null);
    try {
      await deleteFaq(deleting.id);
      toast.success('已删除该 FAQ');
      setDeleting(null);
      refreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : '删除失败');
    } finally {
      setRemoving(false);
    }
  }, [deleting, refreshAll]);

  const handleSaved = useCallback(
    (item: FaqItem) => {
      toast.success(item.status === 'pending' ? '已提交，待人工审核' : '已保存');
      setEditing(null);
      refreshAll();
      scheduleRefresh();
    },
    [refreshAll, scheduleRefresh],
  );

  const handleReviewed = useCallback(() => {
    toast.success('已驳回该 FAQ');
    setRejecting(null);
    refreshAll();
  }, [refreshAll]);

  return (
    <div className="materials-page">
      <div className="materials-container">
        <div className="page-header">
          <div>
            <div className="page-title">FAQ 库</div>
            <div className="page-subtitle">
              从问答记录收录标准问答，人工审核通过后，相似问题会直接命中已收录答案
            </div>
          </div>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={conflictCheck.isPending}
            onClick={handleCheckConflicts}
          >
            {conflictCheck.isPending ? '核对中…' : '检测与资料的冲突'}
          </button>
        </div>

        {consistencySummary && consistencySummary.pendingFaqConflicts > 0 ? (
          <div className="mb-4 flex flex-wrap items-center gap-2 rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            <span className="flex-1">
              {consistencySummary.pendingFaqConflicts} 条 FAQ 回答与资料库不一致，待你确认
            </span>
            <Link
              to="/knowledge/consistency"
              className="font-medium text-amber-900 underline hover:no-underline"
            >
              去审核
            </Link>
          </div>
        ) : null}

        {error && (
          <div className="error-banner">
            <span>⚠</span>
            <span>{error}</span>
            <button
              type="button"
              className="error-banner-close"
              onClick={() => setError(null)}
              aria-label="关闭错误提示"
            >
              ×
            </button>
          </div>
        )}

        <section className="faq-draft-panel" aria-label="待审 FAQ 草稿">
          <div className="faq-draft-panel-header">
            <div className="faq-draft-panel-title">待审草稿</div>
            <div className="faq-draft-panel-hint">
              高置信度回答自动沉淀；通过后才写入 FAQ 库并参与命中，丢弃会删除草稿
            </div>
          </div>
          <FaqDraftList refreshToken={refreshToken} onChanged={refreshAll} />
        </section>

        <div className="link-form-tabs">
          {TABS.map((item: { key: TabKey; label: string }) => (
            <button
              key={item.key}
              type="button"
              className={`link-form-tab${tab === item.key ? ' active' : ''}`}
              onClick={() => setTab(item.key)}
            >
              {item.label}
            </button>
          ))}
        </div>

        <FaqList
          status={tab === 'all' ? undefined : tab}
          refreshToken={refreshToken}
          reviewingId={approvingId}
          onEdit={setEditing}
          onApprove={handleApprove}
          onReject={setRejecting}
          onDelete={setDeleting}
          onViewSource={setViewingSource}
        />
      </div>

      {editing && (
        <FaqFormDialog
          mode="edit"
          faqId={editing.id}
          initialQuestion={editing.question}
          initialAnswer={editing.answer}
          initialKeywords={editing.keywords}
          statusReset={editing.status !== 'pending'}
          onClose={() => setEditing(null)}
          onSaved={handleSaved}
        />
      )}

      {rejecting && (
        <FaqReviewDialog
          faq={rejecting}
          onClose={() => setRejecting(null)}
          onReviewed={handleReviewed}
        />
      )}

      {viewingSource && (
        <FaqSourceDialog faq={viewingSource} onClose={() => setViewingSource(null)} />
      )}

      {deleting && (
        <div
          className="modal-overlay"
          onClick={(e: React.MouseEvent<HTMLDivElement>) => {
            if (e.target === e.currentTarget) setDeleting(null);
          }}
        >
          <div className="modal" role="dialog" aria-modal="true" aria-label="删除 FAQ">
            <div className="modal-header">
              <div className="modal-title">删除 FAQ</div>
              <button
                type="button"
                className="modal-close"
                onClick={() => setDeleting(null)}
                aria-label="关闭删除确认"
              >
                ×
              </button>
            </div>
            <div className="modal-body">
              <div className="draft-edit-question">
                确定删除「{deleting.question}」？删除后不可恢复。
              </div>
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setDeleting(null)}
              >
                取消
              </button>
              <button
                type="button"
                className="btn btn-danger"
                disabled={removing}
                onClick={handleDelete}
              >
                {removing ? '删除中…' : '确认删除'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default FaqPage;
