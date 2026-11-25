import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type { OptimizationDraft, OptimizationDraftStatus } from '@/types';
import { OPTIMIZATION_DRAFT_STATUSES, OPTIMIZATION_DRAFT_STATUS_LABELS } from '@/types';
import { adoptDraft, listDrafts, updateDraft } from '@/api';
import DraftEditDialog from './DraftEditDialog';

const PAGE_SIZE = 10;

type StatusFilter = OptimizationDraftStatus | 'all';

interface DraftListProps {
  refreshToken: number;
}

const formatTime = (iso: string): string =>
  new Date(iso).toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });

const DraftList = ({ refreshToken }: DraftListProps) => {
  const [drafts, setDrafts] = useState<OptimizationDraft[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState<StatusFilter>('all');
  const [loading, setLoading] = useState(true);
  const [initialLoaded, setInitialLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editingDraft, setEditingDraft] = useState<OptimizationDraft | null>(null);
  const [pendingAdoptId, setPendingAdoptId] = useState<string | null>(null);
  const [workingId, setWorkingId] = useState<string | null>(null);

  const fetchDrafts = useCallback(async (): Promise<void> => {
    setLoading(true);
    setError(null);
    try {
      const result = await listDrafts({
        page,
        pageSize: PAGE_SIZE,
        status: status === 'all' ? undefined : status,
      });
      setDrafts(result.items);
      setTotal(result.total);
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载优化草稿失败');
    } finally {
      setLoading(false);
      setInitialLoaded(true);
    }
  }, [page, status]);

  useEffect(() => {
    void fetchDrafts();
  }, [fetchDrafts, refreshToken]);

  const handleAdopt = useCallback(async () => {
    const draftId = pendingAdoptId;
    if (!draftId) return;

    setWorkingId(draftId);
    try {
      const result = await adoptDraft(draftId);
      toast.success(`草稿已采纳，来源问答已写回标准答案（重新评分 ${result.score} 分）`);
      setPendingAdoptId(null);
      void fetchDrafts();
    } catch (err) {
      setPendingAdoptId(null);
      setError(err instanceof Error ? err.message : '采纳优化草稿失败');
    } finally {
      setWorkingId(null);
    }
  }, [pendingAdoptId, fetchDrafts]);

  const handleReject = useCallback(
    async (draft: OptimizationDraft) => {
      setWorkingId(draft.id);
      try {
        await updateDraft(draft.id, { status: 'rejected' });
        toast.success('草稿已忽略');
        void fetchDrafts();
      } catch (err) {
        setError(err instanceof Error ? err.message : '更新优化草稿失败');
      } finally {
        setWorkingId(null);
      }
    },
    [fetchDrafts],
  );

  const handleSaved = useCallback(
    (saved: OptimizationDraft) => {
      setEditingDraft(null);
      setDrafts((prev: OptimizationDraft[]) =>
        prev.map((item: OptimizationDraft) => (item.id === saved.id ? saved : item)),
      );
      toast.success('草稿已保存');
    },
    [],
  );

  const maxPage = Math.max(1, Math.ceil(total / PAGE_SIZE));

  if (loading && !initialLoaded) {
    return (
      <div className="qa-list" aria-hidden="true">
        {[0, 1, 2].map((key: number) => (
          <div className="qa-item" key={key}>
            <div className="skeleton-bar" style={{ width: '45%' }} />
            <div className="skeleton-bar" style={{ width: '85%' }} />
            <div className="skeleton-bar" style={{ width: '30%' }} />
          </div>
        ))}
      </div>
    );
  }

  return (
    <div>
      <div className="table-toolbar">
        <Select
          value={status}
          onValueChange={(value: string) => {
            setStatus(value as StatusFilter);
            setPage(1);
          }}
        >
          <SelectTrigger style={{ width: 160 }} aria-label="草稿状态筛选">
            <SelectValue placeholder="全部状态" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">全部状态</SelectItem>
            {OPTIMIZATION_DRAFT_STATUSES.map((item: OptimizationDraftStatus) => (
              <SelectItem key={item} value={item}>
                {OPTIMIZATION_DRAFT_STATUS_LABELS[item]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => {
            void fetchDrafts();
          }}
        >
          刷新
        </button>
      </div>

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

      {!error && drafts.length === 0 && (
        <div className="empty-state">
          <div className="empty-state-icon">📝</div>
          <div className="empty-state-text">暂无优化草稿</div>
          <div className="empty-state-hint">
            在「低分问答」中点击「生成优化草稿」，系统会基于资料生成标准答案
          </div>
        </div>
      )}

      {drafts.length > 0 && (
        <div className="qa-list">
          {drafts.map((draft: OptimizationDraft) => {
            const working = workingId === draft.id;

            return (
              <div className="qa-item" key={draft.id}>
                <div className="qa-item-header">
                  <span className={`badge badge-${draft.status}`}>
                    {OPTIMIZATION_DRAFT_STATUS_LABELS[draft.status]}
                  </span>
                  <span className="qa-item-question">{draft.question}</span>
                </div>
                <div className="qa-item-answer">{draft.standardAnswer}</div>
                {draft.reason && (
                  <div className="qa-item-reason">{draft.reason}</div>
                )}
                <div className="qa-item-footer">
                  <span>{formatTime(draft.createdAt)}</span>
                  {draft.scoreData && <span>· 原评分 {draft.scoreData.score}</span>}
                  <div className="qa-item-actions">
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => setEditingDraft(draft)}
                    >
                      编辑
                    </button>
                    {draft.status === 'pending' && (
                      <>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          disabled={working}
                          onClick={() => {
                            void handleReject(draft);
                          }}
                        >
                          忽略
                        </button>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          disabled={working}
                          onClick={() => setPendingAdoptId(draft.id)}
                        >
                          采纳
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {total > PAGE_SIZE && (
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
      )}

      <AlertDialog
        open={pendingAdoptId !== null}
        onOpenChange={(open: boolean) => {
          if (!open) setPendingAdoptId(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>采纳优化草稿</AlertDialogTitle>
            <AlertDialogDescription>
              草稿的标准答案会直接覆盖该条问答的原有回答，并按新回答重新评分。该操作不可撤销。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction onClick={handleAdopt}>确认采纳</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {editingDraft && (
        <DraftEditDialog
          draft={editingDraft}
          onClose={() => setEditingDraft(null)}
          onSaved={handleSaved}
        />
      )}
    </div>
  );
};

export default DraftList;
