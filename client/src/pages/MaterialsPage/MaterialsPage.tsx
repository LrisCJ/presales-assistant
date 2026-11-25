import { useState, useEffect, useCallback } from 'react';
import { toast } from 'sonner';
import type { Material, MaterialStatus } from '@/types';
import {
  deleteMaterial,
  listMaterials,
  reprocessMaterial,
} from '@/api';
import MaterialUploader from '@/components/materials/MaterialUploader';
import LinkInputForm from '@/components/materials/LinkInputForm';
import MaterialTable from '@/components/materials/MaterialTable';
import ChunkViewer from '@/components/materials/ChunkViewer';
import EmbeddingProgressCard from '@/components/materials/EmbeddingProgressCard';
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

const PAGE_SIZE = 10;
const SEARCH_DEBOUNCE_MS = 300;

const MaterialsPage = () => {
  const [materials, setMaterials] = useState<Material[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState<MaterialStatus | 'all'>('all');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [initialLoaded, setInitialLoaded] = useState(false);
  const [reloadToken, setReloadToken] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [chunkViewerMaterial, setChunkViewerMaterial] = useState<Material | null>(null);

  const reload = useCallback(() => {
    setReloadToken((value: number) => value + 1);
  }, []);

  // 输入 300ms 防抖后才发起查询
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearch(searchInput.trim());
    }, SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    let cancelled = false;

    const fetchMaterials = async (): Promise<void> => {
      setLoading(true);
      try {
        const result = await listMaterials({
          page,
          pageSize: PAGE_SIZE,
          status: status === 'all' ? undefined : status,
          search: search || undefined,
        });
        if (cancelled) return;
        setMaterials(result.items);
        setTotal(result.total);
        setError(null);
      } catch (err) {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : '加载材料列表失败');
      } finally {
        if (!cancelled) {
          setLoading(false);
          setInitialLoaded(true);
        }
      }
    };

    void fetchMaterials();

    return () => {
      cancelled = true;
    };
  }, [page, status, search, reloadToken]);

  const handleStatusChange = useCallback((next: MaterialStatus | 'all') => {
    setStatus(next);
    setPage(1);
  }, []);

  const handleSearchChange = useCallback((next: string) => {
    setSearchInput(next);
    setPage(1);
  }, []);

  const handleImported = useCallback(() => {
    if (page === 1) {
      reload();
      return;
    }
    setPage(1);
  }, [page, reload]);

  const handleDelete = useCallback(async () => {
    if (!pendingDeleteId) return;
    const deletingId = pendingDeleteId;
    try {
      await deleteMaterial(deletingId);
      setPendingDeleteId(null);
      const remaining = materials.filter(
        (material: Material) => material.id !== deletingId,
      );
      setMaterials(remaining);
      setTotal((prev: number) => Math.max(0, prev - 1));
      toast.success('材料已删除');
      if (remaining.length === 0 && page > 1) {
        setPage(page - 1);
      } else {
        reload();
      }
    } catch (err) {
      setPendingDeleteId(null);
      setError(err instanceof Error ? err.message : '删除失败');
    }
  }, [pendingDeleteId, materials, page, reload]);

  const handleReprocess = useCallback(
    async (material: Material) => {
      try {
        await reprocessMaterial(material.id);
        toast.success('已重新提交处理');
        reload();
      } catch (err) {
        setError(err instanceof Error ? err.message : '重新处理失败');
      }
    },
    [reload],
  );

  return (
    <div className="materials-page">
      <div className="materials-container">
        <div className="page-header">
          <div>
            <div className="page-title">材料管理</div>
            <div className="page-subtitle">
              上传售前资料文件或提交链接，系统将自动切章并建立检索索引
            </div>
          </div>
          <button type="button" className="btn btn-secondary btn-sm" onClick={reload}>
            🔄 刷新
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

        <EmbeddingProgressCard />

        <div className="card" style={{ padding: 'var(--app-space-lg)' }}>
          <h3 style={{ fontSize: 16, fontWeight: 600, marginBottom: 'var(--app-space-md)' }}>
            文件上传
          </h3>
          <MaterialUploader onUploaded={handleImported} />
        </div>

        <div className="card" style={{ padding: 'var(--app-space-lg)' }}>
          <h3 style={{ fontSize: 16, fontWeight: 600, marginBottom: 'var(--app-space-md)' }}>
            链接提交
          </h3>
          <LinkInputForm onSubmitted={handleImported} />
        </div>

        <div>
          <h3 style={{ fontSize: 16, fontWeight: 600, marginBottom: 'var(--app-space-md)' }}>
            材料列表
            {loading && (
              <span
                className="text-muted"
                style={{
                  fontSize: 13,
                  fontWeight: 400,
                  marginLeft: 'var(--app-space-sm)',
                }}
              >
                加载中…
              </span>
            )}
          </h3>
          {loading && !initialLoaded ? (
            <div className="card empty-state">
              <div className="loading-dots" style={{ fontSize: 24 }}>
                <span />
                <span />
                <span />
              </div>
              <div className="text-secondary mt-md">加载材料列表…</div>
            </div>
          ) : (
            <MaterialTable
              materials={materials}
              total={total}
              page={page}
              pageSize={PAGE_SIZE}
              status={status}
              search={searchInput}
              loading={loading}
              onStatusChange={handleStatusChange}
              onSearchChange={handleSearchChange}
              onPageChange={setPage}
              onViewChunks={setChunkViewerMaterial}
              onDelete={setPendingDeleteId}
              onReprocess={handleReprocess}
            />
          )}
        </div>
      </div>

      {chunkViewerMaterial && (
        <ChunkViewer
          material={chunkViewerMaterial}
          onClose={() => setChunkViewerMaterial(null)}
        />
      )}

      <AlertDialog
        open={pendingDeleteId !== null}
        onOpenChange={(open: boolean) => {
          if (!open) setPendingDeleteId(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>删除材料</AlertDialogTitle>
            <AlertDialogDescription>
              确定要删除此材料吗？相关章节也将被删除。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete}>删除</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default MaterialsPage;
