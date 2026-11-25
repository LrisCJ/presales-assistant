import type { Material, MaterialStatus } from '@/types';
import {
  FILE_TYPE_LABELS,
  MATERIAL_SOURCE_TYPE_LABELS,
  MATERIAL_STATUSES,
  MATERIAL_STATUS_LABELS,
  isMaterialStatus,
} from '@shared/api.interface';

interface MaterialTableProps {
  materials: Material[];
  total: number;
  page: number;
  pageSize: number;
  status: MaterialStatus | 'all';
  search: string;
  loading: boolean;
  onStatusChange: (status: MaterialStatus | 'all') => void;
  onSearchChange: (search: string) => void;
  onPageChange: (page: number) => void;
  onViewChunks: (material: Material) => void;
  onDelete: (id: string) => void;
  onReprocess: (material: Material) => void;
}

const formatDate = (iso: string): string =>
  new Date(iso).toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });

const MaterialTable = ({
  materials,
  total,
  page,
  pageSize,
  status,
  search,
  loading,
  onStatusChange,
  onSearchChange,
  onPageChange,
  onViewChunks,
  onDelete,
  onReprocess,
}: MaterialTableProps) => {
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const hasFilters = status !== 'all' || search.trim().length > 0;
  const isEmpty = materials.length === 0;

  return (
    <div aria-busy={loading}>
      <div className="table-toolbar">
        <select
          className="filter-select"
          aria-label="按状态筛选"
          value={status}
          onChange={(e: React.ChangeEvent<HTMLSelectElement>) => {
            const value = e.target.value;
            onStatusChange(isMaterialStatus(value) ? value : 'all');
          }}
        >
          <option value="all">全部状态</option>
          {MATERIAL_STATUSES.map((item: MaterialStatus) => (
            <option key={item} value={item}>
              {MATERIAL_STATUS_LABELS[item]}
            </option>
          ))}
        </select>
        <input
          className="table-search"
          type="text"
          aria-label="搜索材料"
          placeholder="搜索标题或 URL…"
          value={search}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
            onSearchChange(e.target.value)
          }
        />
      </div>

      {isEmpty ? (
        hasFilters ? (
          <div className="empty-state">
            <div className="empty-state-text">没有匹配的材料</div>
            {loading && <div className="empty-state-hint">加载中…</div>}
          </div>
        ) : (
          <div className="empty-state">
            <div className="empty-state-icon">📋</div>
            <div className="empty-state-text">暂无材料</div>
            <div className="empty-state-hint">请上传文件或提交链接以添加材料</div>
          </div>
        )
      ) : (
        <>
          <div className="material-table-wrapper card">
            <table className="material-table">
              <thead>
                <tr>
                  <th>标题</th>
                  <th>来源</th>
                  <th>类型</th>
                  <th>状态</th>
                  <th>章节</th>
                  <th>字符数</th>
                  <th>创建时间</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                {materials.map((material: Material) => (
                  <tr key={material.id}>
                    <td style={{ maxWidth: 240 }}>
                      <div
                        title={material.title}
                        style={{
                          fontWeight: 500,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {material.title}
                      </div>
                      {material.status === 'failed' && material.errorMessage && (
                        <div
                          title={material.errorMessage}
                          style={{
                            fontSize: 12,
                            color: 'var(--app-color-error)',
                            marginTop: 2,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {material.errorMessage}
                        </div>
                      )}
                    </td>
                    <td>
                      <span className="text-secondary">
                        {MATERIAL_SOURCE_TYPE_LABELS[material.sourceType]}
                      </span>
                    </td>
                    <td>
                      <span className="text-secondary">
                        {FILE_TYPE_LABELS[material.fileType]}
                      </span>
                    </td>
                    <td>
                      <span className={`badge badge-${material.status}`}>
                        <span className={`badge-dot ${material.status}`} />
                        {MATERIAL_STATUS_LABELS[material.status]}
                      </span>
                    </td>
                    <td>
                      <span className={material.chunkCount > 0 ? '' : 'text-muted'}>
                        {material.chunkCount}
                      </span>
                    </td>
                    <td>
                      <span className="text-secondary">
                        {material.charCount > 0
                          ? material.charCount.toLocaleString()
                          : '—'}
                      </span>
                    </td>
                    <td>
                      <span
                        className="text-secondary"
                        style={{ fontSize: 13, whiteSpace: 'nowrap' }}
                      >
                        {formatDate(material.createdAt)}
                      </span>
                    </td>
                    <td>
                      <div className="material-table-actions">
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => onViewChunks(material)}
                          title="查看章节"
                          aria-label={`查看 ${material.title} 的章节`}
                          disabled={material.chunkCount === 0}
                        >
                          📄 章节
                        </button>
                        {material.status === 'failed' && (
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => onReprocess(material)}
                            title="重新处理"
                            aria-label={`重新处理 ${material.title}`}
                          >
                            🔄 重试
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => onDelete(material.id)}
                          title="删除"
                          aria-label={`删除 ${material.title}`}
                          style={{ color: 'var(--app-color-error)' }}
                        >
                          🗑
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {total > 0 && (
            <div className="pagination">
              <button
                type="button"
                className="pagination-btn"
                onClick={() => onPageChange(Math.max(1, page - 1))}
                disabled={page <= 1 || loading}
              >
                上一页
              </button>
              <span className="pagination-info">
                第 {page} / {totalPages} 页（共 {total} 条）
              </span>
              <button
                type="button"
                className="pagination-btn"
                onClick={() => onPageChange(Math.min(totalPages, page + 1))}
                disabled={page >= totalPages || loading}
              >
                下一页
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
};

export default MaterialTable;
