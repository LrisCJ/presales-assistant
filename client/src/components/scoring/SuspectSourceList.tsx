import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import type { SuspectSource } from '@shared/api.interface';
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
import { clearSuspectSource, listSuspectSources } from '@/api';

const PAGE_SIZE = 10;

interface SuspectSourceListProps {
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

const SuspectSourceList = ({ refreshToken }: SuspectSourceListProps) => {
  const [items, setItems] = useState<SuspectSource[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [initialLoaded, setInitialLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingClear, setPendingClear] = useState<SuspectSource | null>(null);
  const [clearing, setClearing] = useState(false);

  const fetchSources = useCallback(async (): Promise<void> => {
    setLoading(true);
    setError(null);
    try {
      const result = await listSuspectSources({ page, pageSize: PAGE_SIZE });
      setItems(result.items);
      setTotal(result.total);
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载疑似来源失败');
    } finally {
      setLoading(false);
      setInitialLoaded(true);
    }
  }, [page]);

  useEffect(() => {
    void fetchSources();
  }, [fetchSources, refreshToken]);

  const handleClear = useCallback(async (): Promise<void> => {
    const target = pendingClear;
    if (!target) return;
    setClearing(true);
    try {
      await clearSuspectSource(target.chunkId);
      toast.success('已清除该来源的疑似标记');
      setPendingClear(null);
      const result = await listSuspectSources({ page, pageSize: PAGE_SIZE });
      setItems(result.items);
      setTotal(result.total);
    } catch (err) {
      setError(err instanceof Error ? err.message : '清除疑似标记失败');
    } finally {
      setClearing(false);
    }
  }, [pendingClear, page]);

  const maxPage = Math.max(1, Math.ceil(total / PAGE_SIZE));

  if (loading && !initialLoaded) {
    return (
      <div className="material-table-wrapper" aria-hidden="true">
        <table className="material-table">
          <thead>
            <tr>
              <th>文档名</th>
              <th>章节</th>
              <th>标记原因</th>
              <th>标记次数</th>
              <th>标记时间</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            {[0, 1, 2].map((key: number) => (
              <tr key={key}>
                <td>
                  <div className="skeleton-bar" style={{ width: 160 }} />
                </td>
                <td>
                  <div className="skeleton-bar" style={{ width: 100 }} />
                </td>
                <td>
                  <div className="skeleton-bar" style={{ width: 200 }} />
                </td>
                <td>
                  <div className="skeleton-bar" style={{ width: 40 }} />
                </td>
                <td>
                  <div className="skeleton-bar" style={{ width: 120 }} />
                </td>
                <td>
                  <div className="skeleton-bar" style={{ width: 64 }} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  return (
    <div>
      {error && (
        <div className="error-banner">
          <span>⚠</span>
          <span>{error}</span>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => {
              void fetchSources();
            }}
          >
            重试
          </button>
        </div>
      )}

      {items.length === 0 && !error ? (
        <div className="empty-state">
          <div className="empty-state-icon">🔍</div>
          <div className="empty-state-text">暂无疑似来源</div>
          <div className="empty-state-hint">
            被点踩或纠正的回答所引用的知识库片段会在这里列出，便于复核材料是否过期
          </div>
        </div>
      ) : (
        <>
          <div className="material-table-wrapper">
            <table className="material-table">
              <thead>
                <tr>
                  <th>文档名</th>
                  <th>章节</th>
                  <th>标记原因</th>
                  <th>标记次数</th>
                  <th>标记时间</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item: SuspectSource) => (
                  <tr key={item.chunkId}>
                    <td style={{ maxWidth: 220 }}>{item.materialTitle}</td>
                    <td style={{ maxWidth: 180 }}>{item.sectionTitle ?? '—'}</td>
                    <td style={{ maxWidth: 260 }}>{item.reason}</td>
                    <td>{item.flagCount}</td>
                    <td>{formatTime(item.flaggedAt)}</td>
                    <td>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        disabled={clearing}
                        onClick={() => setPendingClear(item)}
                      >
                        清除标记
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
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
        </>
      )}

      <AlertDialog
        open={pendingClear !== null}
        onOpenChange={(open: boolean) => {
          if (!open) setPendingClear(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>清除疑似来源标记</AlertDialogTitle>
            <AlertDialogDescription>
              清除后该片段不再出现在疑似来源列表，重新被点踩时会再次标记。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction
              disabled={clearing}
              onClick={() => {
                void handleClear();
              }}
            >
              确认清除
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default SuspectSourceList;
