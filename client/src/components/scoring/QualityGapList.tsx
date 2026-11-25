import { useCallback, useEffect, useState } from 'react';
import {
  QUALITY_GAP_TYPES,
  QUALITY_GAP_TYPE_LABELS,
  type QualityGapItem,
  type QualityGapType,
} from '@shared/api.interface';
import { listQualityGaps } from '@/api';

const PAGE_SIZE = 10;

type TypeFilter = QualityGapType | 'all';

const TYPE_FILTERS: { key: TypeFilter; label: string }[] = [
  { key: 'all', label: '全部' },
  ...QUALITY_GAP_TYPES.map((item: QualityGapType) => ({
    key: item,
    label: QUALITY_GAP_TYPE_LABELS[item],
  })),
];

interface QualityGapListProps {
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

const QualityGapList = ({ refreshToken }: QualityGapListProps) => {
  const [type, setType] = useState<TypeFilter>('all');
  const [items, setItems] = useState<QualityGapItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [initialLoaded, setInitialLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchGaps = useCallback(async (): Promise<void> => {
    setLoading(true);
    setError(null);
    try {
      const result = await listQualityGaps({
        page,
        pageSize: PAGE_SIZE,
        type: type === 'all' ? undefined : type,
      });
      setItems(result.items);
      setTotal(result.total);
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载质量缺口失败');
    } finally {
      setLoading(false);
      setInitialLoaded(true);
    }
  }, [page, type]);

  useEffect(() => {
    void fetchGaps();
  }, [fetchGaps, refreshToken]);

  const maxPage = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div>
      <div className="link-form-tabs" role="group" aria-label="按缺口类型筛选">
        {TYPE_FILTERS.map((option: { key: TypeFilter; label: string }) => (
          <button
            key={option.key}
            type="button"
            className={`link-form-tab${type === option.key ? ' active' : ''}`}
            aria-pressed={type === option.key}
            onClick={() => {
              setType(option.key);
              setPage(1);
            }}
          >
            {option.label}
          </button>
        ))}
      </div>

      {error && (
        <div className="error-banner">
          <span>⚠</span>
          <span>{error}</span>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => {
              void fetchGaps();
            }}
          >
            重试
          </button>
        </div>
      )}

      {loading && !initialLoaded ? (
        <div className="material-table-wrapper" aria-hidden="true">
          <table className="material-table">
            <thead>
              <tr>
                <th>提问</th>
                <th>出现次数</th>
                <th>低置信度次数</th>
                <th>无依据次数</th>
                <th>点踩次数</th>
                <th>最近提问时间</th>
                <th>命中最多的来源文档</th>
              </tr>
            </thead>
            <tbody>
              {[0, 1, 2].map((key: number) => (
                <tr key={key}>
                  <td>
                    <div className="skeleton-bar" style={{ width: 220 }} />
                  </td>
                  <td>
                    <div className="skeleton-bar" style={{ width: 40 }} />
                  </td>
                  <td>
                    <div className="skeleton-bar" style={{ width: 40 }} />
                  </td>
                  <td>
                    <div className="skeleton-bar" style={{ width: 40 }} />
                  </td>
                  <td>
                    <div className="skeleton-bar" style={{ width: 40 }} />
                  </td>
                  <td>
                    <div className="skeleton-bar" style={{ width: 120 }} />
                  </td>
                  <td>
                    <div className="skeleton-bar" style={{ width: 140 }} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : items.length === 0 && !error ? (
        <div className="empty-state">
          <div className="empty-state-icon">🎯</div>
          <div className="empty-state-text">
            暂无质量缺口，说明检索与回答质量稳定
          </div>
        </div>
      ) : (
        <>
          <div className="material-table-wrapper">
            <table className="material-table">
              <thead>
                <tr>
                  <th>提问</th>
                  <th>出现次数</th>
                  <th>低置信度次数</th>
                  <th>无依据次数</th>
                  <th>点踩次数</th>
                  <th>最近提问时间</th>
                  <th>命中最多的来源文档</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item: QualityGapItem, index: number) => (
                  <tr key={`${item.question}-${index}`}>
                    <td style={{ maxWidth: 320 }}>{item.question}</td>
                    <td>{item.occurrences}</td>
                    <td>{item.lowConfidenceCount}</td>
                    <td>{item.noEvidenceCount}</td>
                    <td>{item.negativeCount}</td>
                    <td>{formatTime(item.lastAskedAt)}</td>
                    <td style={{ maxWidth: 220 }}>
                      {item.topMaterialTitle ?? '—'}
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
    </div>
  );
};

export default QualityGapList;
