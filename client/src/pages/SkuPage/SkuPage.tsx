import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import type { ProductCategory, SkuImportResult, SkuProduct } from '@shared/api.interface';
import { PRODUCT_CATEGORIES, PRODUCT_CATEGORY_LABELS } from '@shared/api.interface';
import { listSkus } from '@/api';
import { UniversalLink } from '@lark-apaas/client-toolkit/components/UniversalLink';
import SkuImportDialog from './SkuImportDialog';

const PAGE_SIZE = 20;
const SKELETON_ROWS = 5;

const SKELETON_WIDTHS: string[] = ['60%', '35%', '80%', '50%', '40%', '45%', '35%'];

type CategoryFilter = 'all' | ProductCategory;

const CATEGORY_FILTERS: Array<{ value: CategoryFilter; label: string }> = [
  { value: 'all', label: '全部' },
  ...PRODUCT_CATEGORIES.map((value: ProductCategory) => ({
    value,
    label: PRODUCT_CATEGORY_LABELS[value],
  })),
];

const SkuTableSkeleton: React.FC = () => (
  <div className="material-table-wrapper">
    <table className="material-table">
      <thead>
        <tr>
          <th>SKU</th>
          <th>产品名称</th>
          <th>分类</th>
          <th>产品线</th>
          <th>产品阶段</th>
          <th>团队</th>
          <th>商详页</th>
        </tr>
      </thead>
      <tbody>
        {Array.from({ length: SKELETON_ROWS }).map((_: unknown, rowIndex: number) => (
          <tr key={`skeleton-${rowIndex}`}>
            {SKELETON_WIDTHS.map((width: string, cellIndex: number) => (
              <td key={`skeleton-cell-${cellIndex}`}>
                <span
                  className="skeleton-bar"
                  style={{ display: 'block', width }}
                />
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);

const SkuPage: React.FC = () => {
  const [items, setItems] = useState<SkuProduct[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [keyword, setKeyword] = useState('');
  const [category, setCategory] = useState<CategoryFilter>('all');
  const [searchInput, setSearchInput] = useState('');
  const [refreshToken, setRefreshToken] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [importOpen, setImportOpen] = useState(false);

  const load = useCallback(async (): Promise<void> => {
    setLoading(true);
    setError('');
    try {
      const data = await listSkus({
        keyword: keyword || undefined,
        category: category === 'all' ? undefined : category,
        page,
        pageSize: PAGE_SIZE,
      });
      setItems(data.items);
      setTotal(data.total);
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载 SKU 列表失败');
      setItems([]);
      setTotal(0);
    } finally {
      setLoading(false);
    }
  }, [keyword, category, page, refreshToken]);

  useEffect(() => {
    void load();
  }, [load]);

  const totalPages = useMemo(
    () => Math.max(1, Math.ceil(total / PAGE_SIZE)),
    [total],
  );

  const applySearch = (): void => {
    setKeyword(searchInput.trim());
    setPage(1);
  };

  const applyCategory = (next: CategoryFilter): void => {
    setCategory(next);
    setPage(1);
  };

  const handleImported = (result: SkuImportResult): void => {
    setImportOpen(false);
    toast.success(`导入完成：新增 ${result.inserted} 条 / 更新 ${result.updated} 条`);
    setPage(1);
    setRefreshToken((prev: number) => prev + 1);
  };

  return (
    <div className="materials-page">
      <div className="materials-container">
        <header className="page-header">
          <div>
            <div className="page-title">SKU 产品</div>
            <div className="page-subtitle">
              SKU 是产品在销售与商详页上的唯一标识，这里维护 SKU 与产品名称、商详页的对应关系，共{' '}
              {total} 条
            </div>
          </div>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => setImportOpen(true)}
          >
            导入 CSV
          </button>
        </header>

        {error ? (
          <div className="error-banner">
            <span>{error}</span>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                void load();
              }}
              disabled={loading}
            >
              重试
            </button>
            <button
              type="button"
              className="error-banner-close"
              onClick={() => setError('')}
              aria-label="关闭错误提示"
            >
              ×
            </button>
          </div>
        ) : null}

        <div className="card" style={{ padding: 'var(--app-space-lg)' }}>
          <div className="table-toolbar">
            <div className="flex gap-sm" role="group" aria-label="按分类筛选">
              {CATEGORY_FILTERS.map(
                (option: { value: CategoryFilter; label: string }) => (
                  <button
                    key={option.value}
                    type="button"
                    className={`btn btn-sm ${
                      category === option.value ? 'btn-primary' : 'btn-ghost'
                    }`}
                    aria-pressed={category === option.value}
                    onClick={() => applyCategory(option.value)}
                  >
                    {option.label}
                  </button>
                ),
              )}
            </div>
            <input
              className="input table-search"
              placeholder="搜索 SKU 或产品名称，回车搜索"
              value={searchInput}
              onChange={(event: React.ChangeEvent<HTMLInputElement>) =>
                setSearchInput(event.target.value)
              }
              onKeyDown={(event: React.KeyboardEvent<HTMLInputElement>) => {
                if (event.key === 'Enter') applySearch();
              }}
              aria-label="按 SKU 或产品名称搜索"
            />
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={applySearch}
            >
              搜索
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                void load();
              }}
              disabled={loading}
            >
              刷新
            </button>
          </div>

          {loading ? (
            <SkuTableSkeleton />
          ) : items.length === 0 ? (
            <div className="empty-state">
              <div className="empty-state-icon">◇</div>
              <div className="empty-state-text">
                {keyword
                  ? `没有匹配「${keyword}」的 SKU 产品`
                  : category !== 'all'
                    ? `「${PRODUCT_CATEGORY_LABELS[category]}」分类下还没有 SKU`
                    : '还没有 SKU 产品数据'}
              </div>
              <div className="empty-state-hint">
                {keyword
                  ? '换个 SKU 或产品名称再试，或清空关键字查看全部记录'
                  : '点击右上角「导入 CSV」粘贴 SKU 与产品对应关系'}
              </div>
            </div>
          ) : (
            <div className="material-table-wrapper">
              <table className="material-table">
                <thead>
                  <tr>
                    <th>SKU</th>
                    <th>产品名称</th>
                    <th>分类</th>
                    <th>产品线</th>
                    <th>产品阶段</th>
                    <th>团队</th>
                    <th>商详页</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((item: SkuProduct) => (
                    <tr key={item.sku}>
                      <td
                        style={{
                          fontFamily: 'var(--app-font-mono)',
                          fontWeight: 600,
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {item.sku}
                      </td>
                      <td className="material-title-cell" title={item.productName}>
                        {item.productName}
                      </td>
                      <td>
                        <span className="inline-flex items-center rounded-full border border-border bg-muted px-2 py-0.5 text-[12px] text-muted-foreground">
                          {PRODUCT_CATEGORY_LABELS[item.productCategory]}
                        </span>
                      </td>
                      <td>{item.productLine ?? '—'}</td>
                      <td>{item.productStage ?? '—'}</td>
                      <td>{item.team ?? '—'}</td>
                      <td>
                        {item.productUrl ? (
                          <UniversalLink
                            to={item.productUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            商详页
                          </UniversalLink>
                        ) : (
                          <span style={{ color: 'var(--app-color-text-muted)' }}>
                            —
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="pagination pagination-split">
            <span>
              第 {page} / {totalPages} 页，共 {total} 条
            </span>
            <div className="flex gap-sm">
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                disabled={page <= 1 || loading}
                onClick={() => setPage((prev: number) => Math.max(1, prev - 1))}
              >
                上一页
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                disabled={page >= totalPages || loading}
                onClick={() => setPage((prev: number) => prev + 1)}
              >
                下一页
              </button>
            </div>
          </div>
        </div>
      </div>

      {importOpen ? (
        <SkuImportDialog
          onClose={() => setImportOpen(false)}
          onImported={handleImported}
        />
      ) : null}
    </div>
  );
};

export default SkuPage;
