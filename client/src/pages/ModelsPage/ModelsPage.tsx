import { useCallback, useEffect, useMemo, useState } from 'react';

import ModelRelationTable from '@client/src/components/models/ModelRelationTable';
import {
  importModelRelations,
  listModelRelations,
  reviewModelRelations,
} from '@client/src/api';
import type {
  ModelRelation,
  ModelRelationStatus,
} from '@shared/api.interface';
import {
  MODEL_RELATION_STATUSES,
  MODEL_RELATION_STATUS_LABELS,
} from '@shared/api.interface';

const PAGE_SIZE = 20;

const ModelsPage: React.FC = () => {
  const [items, setItems] = useState<ModelRelation[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState<ModelRelationStatus>('pending');
  const [keyword, setKeyword] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [rejectNote, setRejectNote] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [importText, setImportText] = useState('');

  const load = useCallback(async (): Promise<void> => {
    setLoading(true);
    setError('');
    try {
      const data = await listModelRelations({
        page,
        pageSize: PAGE_SIZE,
        status,
        keyword: keyword || undefined,
      });
      setItems(data.items);
      setTotal(data.total);
      setSelectedIds([]);
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载型号关系失败');
      setItems([]);
      setTotal(0);
    } finally {
      setLoading(false);
    }
  }, [page, status, keyword]);

  useEffect(() => {
    void load();
  }, [load]);

  const totalPages = useMemo(
    () => Math.max(1, Math.ceil(total / PAGE_SIZE)),
    [total],
  );

  const toggleOne = (id: string): void => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const toggleAll = (): void => {
    setSelectedIds((prev) =>
      prev.length === items.length ? [] : items.map((item) => item.id),
    );
  };

  const handleReview = async (
    ids: string[],
    action: 'approve' | 'reject',
  ): Promise<void> => {
    if (ids.length === 0) {
      setError('请先选择要审核的关系');
      return;
    }
    if (action === 'reject' && !rejectNote.trim()) {
      setError('驳回需填写理由');
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await reviewModelRelations({
        ids,
        action,
        note: action === 'reject' ? rejectNote.trim() : undefined,
      });
      setNotice(`已${action === 'approve' ? '通过' : '驳回'} ${result.updated} 条关系`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : '审核失败');
    } finally {
      setBusy(false);
    }
  };

  const handleImport = async (): Promise<void> => {
    let parsed: unknown;
    try {
      parsed = JSON.parse(importText);
    } catch {
      setError('导入内容不是合法 JSON');
      return;
    }
    if (
      typeof parsed !== 'object' ||
      parsed === null ||
      !Array.isArray((parsed as { cards?: unknown }).cards)
    ) {
      setError('导入内容需包含 cards 数组');
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await importModelRelations(
        parsed as Parameters<typeof importModelRelations>[0],
      );
      setNotice(
        `导入完成：${result.cards} 张卡片 / ${result.models} 个型号 / ${result.pairs} 条候选关系，新增 ${result.created}、更新 ${result.updated}、保留已审核 ${result.keptReviewed}`,
      );
      setStatus('pending');
      setPage(1);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : '导入失败');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="materials-page">
      <header className="page-header">
        <div>
          <h1 className="page-title">型号关系</h1>
          <p className="page-subtitle">
            来自 Seeed wiki 产品卡片结构的型号继承候选：同一卡片并列的型号视为同系列同载板，
            指向同一详情页的型号视为同硬件平台。审核通过后，精确型号无直接资料时按同平台型号规格回退并披露来源。
          </p>
        </div>
      </header>

      {error ? (
        <div className="error-banner">
          <span>{error}</span>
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

      {notice ? <div className="notice-banner">{notice}</div> : null}

      <div className="card">
        <div className="table-toolbar">
          <select
            className="input"
            value={status}
            onChange={(event) => {
              setStatus(event.target.value as ModelRelationStatus);
              setPage(1);
            }}
            aria-label="按状态筛选"
          >
            {MODEL_RELATION_STATUSES.map((value) => (
              <option key={value} value={value}>
                {MODEL_RELATION_STATUS_LABELS[value]}
              </option>
            ))}
          </select>
          <input
            className="input"
            placeholder="按型号搜索，如 J4011"
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                setKeyword(searchInput.trim());
                setPage(1);
              }
            }}
            aria-label="按型号搜索"
          />
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => {
              setKeyword(searchInput.trim());
              setPage(1);
            }}
          >
            搜索
          </button>
          <input
            className="input"
            placeholder="驳回理由（驳回时必填）"
            value={rejectNote}
            onChange={(event) => setRejectNote(event.target.value)}
            aria-label="驳回理由"
          />
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={busy || selectedIds.length === 0}
            onClick={() => void handleReview(selectedIds, 'approve')}
          >
            批量通过{selectedIds.length > 0 ? `（${selectedIds.length}）` : ''}
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={busy || selectedIds.length === 0}
            onClick={() => void handleReview(selectedIds, 'reject')}
          >
            批量驳回
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => void load()}
            disabled={loading}
          >
            刷新
          </button>
        </div>

        {loading ? (
          <div className="empty-state">
            <div className="empty-state-text">正在加载型号关系…</div>
          </div>
        ) : items.length === 0 ? (
          <div className="empty-state">
            <div className="empty-state-icon">◇</div>
            <div className="empty-state-text">当前筛选下没有型号关系</div>
            <div className="empty-state-hint">
              可从下方导入 wiki 产品卡片生成候选关系，或切换状态筛选查看已审核记录
            </div>
          </div>
        ) : (
          <ModelRelationTable
            items={items}
            selectedIds={selectedIds}
            busy={busy}
            onToggle={toggleOne}
            onToggleAll={toggleAll}
            onReview={(ids, action) => void handleReview(ids, action)}
          />
        )}

        <div className="pagination pagination-split">
          <span>
            共 {total} 条 · 第 {page} / {totalPages} 页
          </span>
          <div className="flex gap-sm">
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              disabled={page <= 1 || loading}
              onClick={() => setPage((prev) => Math.max(1, prev - 1))}
            >
              上一页
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              disabled={page >= totalPages || loading}
              onClick={() => setPage((prev) => prev + 1)}
            >
              下一页
            </button>
          </div>
        </div>
      </div>

      <details className="card import-panel">
        <summary>从 wiki 卡片导入候选关系</summary>
        <p className="page-subtitle">
          粘贴形如 {'{"pageUrl":"…","cards":[{"category":"Classic","name":"reComputer J4011 / reComputer J4011B","detailUrl":"https://…"}]}'} 的 JSON。
          导入只生成待审核记录，不会写入知识库。
        </p>
        <textarea
          className="input import-textarea"
          value={importText}
          onChange={(event) => setImportText(event.target.value)}
          placeholder="粘贴导入载荷 JSON"
          aria-label="导入载荷 JSON"
        />
        <button
          type="button"
          className="btn btn-primary btn-sm"
          disabled={busy || !importText.trim()}
          onClick={() => void handleImport()}
        >
          导入候选关系
        </button>
      </details>
    </div>
  );
};

export default ModelsPage;
