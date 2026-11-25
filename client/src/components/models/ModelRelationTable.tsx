import type { ModelRelation, ModelRelationStatus } from '@shared/api.interface';
import {
  MODEL_RELATION_CONFIDENCE_LABELS,
  MODEL_RELATION_STATUS_LABELS,
  MODEL_RELATION_TYPE_LABELS,
} from '@shared/api.interface';
import { UniversalLink } from '@lark-apaas/client-toolkit/components/UniversalLink';

interface ModelRelationTableProps {
  items: ModelRelation[];
  selectedIds: string[];
  busy: boolean;
  onToggle: (id: string) => void;
  onToggleAll: () => void;
  onReview: (ids: string[], action: 'approve' | 'reject') => void;
}

const STATUS_BADGE: Record<ModelRelationStatus, string> = {
  pending: 'badge badge-pending',
  approved: 'badge badge-ready',
  rejected: 'badge badge-failed',
};

const ModelRelationTable: React.FC<ModelRelationTableProps> = ({
  items,
  selectedIds,
  busy,
  onToggle,
  onToggleAll,
  onReview,
}) => {
  const allSelected =
    items.length > 0 && items.every((item) => selectedIds.includes(item.id));

  return (
    <div className="material-table-wrapper">
      <table className="material-table">
        <thead>
          <tr>
            <th className="cell-check">
              <input
                type="checkbox"
                checked={allSelected}
                onChange={onToggleAll}
                aria-label="全选当前页关系"
              />
            </th>
            <th>发起型号</th>
            <th>继承型号（提供规格）</th>
            <th>关系类型</th>
            <th>置信度</th>
            <th>证据</th>
            <th>来源</th>
            <th>状态</th>
            <th className="material-table-actions">操作</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => (
            <tr key={item.id}>
              <td className="cell-check">
                <input
                  type="checkbox"
                  checked={selectedIds.includes(item.id)}
                  onChange={() => onToggle(item.id)}
                  aria-label={`选择 ${item.modelName} 继承 ${item.inheritedModel}`}
                />
              </td>
              <td>{item.modelName}</td>
              <td>{item.inheritedModel}</td>
              <td>{MODEL_RELATION_TYPE_LABELS[item.relationType]}</td>
              <td>{MODEL_RELATION_CONFIDENCE_LABELS[item.confidence]}</td>
              <td className="cell-evidence" title={item.evidence}>
                {item.evidence}
              </td>
              <td>
                <UniversalLink to={item.sourceUrl} target="_blank" rel="noreferrer">
                  详情页
                </UniversalLink>
              </td>
              <td>
                <span className={STATUS_BADGE[item.status]}>
                  {MODEL_RELATION_STATUS_LABELS[item.status]}
                </span>
                {item.reviewNote ? (
                  <span className="cell-note">{item.reviewNote}</span>
                ) : null}
              </td>
              <td className="material-table-actions">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={busy}
                  onClick={() => onReview([item.id], 'approve')}
                >
                  通过
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  disabled={busy}
                  onClick={() => onReview([item.id], 'reject')}
                >
                  驳回
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

export default ModelRelationTable;
