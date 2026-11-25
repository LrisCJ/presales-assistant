import { useCallback, useEffect, useState, type CSSProperties } from 'react';
import { toast } from 'sonner';
import {
  CONFIDENCE_LEVEL_LABELS,
  GOLDEN_QA_CATEGORIES,
  GOLDEN_QA_CATEGORY_LABELS,
  isConfidenceLevel,
  isGoldenQaCategory,
  type CreateGoldenQaCaseRequest,
  type GoldenQaCase,
  type GoldenQaCategory,
  type GoldenQaRunHistoryItem,
  type GoldenQaRunItem,
  type GoldenQaRunResult,
  type UpdateGoldenQaCaseRequest,
} from '@shared/api.interface';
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
import { Checkbox } from '@/components/ui/checkbox';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  createGoldenCase,
  deleteGoldenCase,
  listGoldenCases,
  listGoldenRunHistory,
  runGoldenCases,
  updateGoldenCase,
} from '@/api';

const CASE_PAGE_SIZE = 10;
const HISTORY_PAGE_SIZE = 10;

const SECTION_STYLE: CSSProperties = {
  padding: 'var(--app-space-lg)',
  marginBottom: 'var(--app-space-lg)',
};

const SECTION_TITLE_STYLE: CSSProperties = {
  fontSize: 16,
  fontWeight: 600,
  marginBottom: 'var(--app-space-md)',
};

const META_TEXT_STYLE: CSSProperties = {
  fontSize: 12,
  color: 'var(--app-color-text-muted)',
};

const STAT_LABEL_STYLE: CSSProperties = {
  fontSize: 12,
  color: 'var(--app-color-text-muted)',
  marginBottom: 'var(--app-space-xs)',
};

const STAT_VALUE_STYLE: CSSProperties = {
  fontSize: 22,
  fontWeight: 700,
};

const CELL_CLAMP_STYLE: CSSProperties = {
  maxWidth: 260,
};

const formatTime = (iso: string): string =>
  new Date(iso).toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });

const parseKeywords = (raw: string): string[] =>
  raw
    .split(',')
    .map((item: string) => item.trim())
    .filter((item: string) => item.length > 0);

const confidenceLabel = (value: string | null): string => {
  if (!value) return '—';
  return isConfidenceLevel(value) ? CONFIDENCE_LEVEL_LABELS[value] : value;
};

const passRateText = (passed: number, total: number): string => {
  if (total <= 0) return '—';
  return `${Math.round((passed / total) * 100)}%`;
};

type FormMode = 'create' | 'edit';

interface GoldenCaseFormDialogProps {
  mode: FormMode;
  initialCase: GoldenQaCase | null;
  onClose: () => void;
  onSaved: () => void;
}

const GoldenCaseFormDialog = ({
  mode,
  initialCase,
  onClose,
  onSaved,
}: GoldenCaseFormDialogProps) => {
  const [question, setQuestion] = useState(initialCase?.question ?? '');
  const [category, setCategory] = useState<GoldenQaCategory>(
    initialCase?.category ?? 'spec',
  );
  const [materialKeyword, setMaterialKeyword] = useState(
    initialCase?.expectedMaterialKeyword ?? '',
  );
  const [keywordsText, setKeywordsText] = useState(
    (initialCase?.expectedKeywords ?? []).join(', '),
  );
  const [acceptance, setAcceptance] = useState(initialCase?.acceptance ?? '');
  const [enabled, setEnabled] = useState(initialCase?.enabled ?? true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const handleEsc = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [onClose]);

  const handleSave = useCallback(async (): Promise<void> => {
    const trimmedQuestion = question.trim();
    if (!trimmedQuestion) {
      setError('提问不能为空');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const expectedKeywords = parseKeywords(keywordsText);
      if (mode === 'create') {
        const body: CreateGoldenQaCaseRequest = {
          question: trimmedQuestion,
          category,
          expectedMaterialKeyword: materialKeyword.trim(),
          expectedKeywords,
          acceptance: acceptance.trim(),
          enabled,
        };
        await createGoldenCase(body);
        toast.success('回归用例已创建');
      } else if (initialCase) {
        const body: UpdateGoldenQaCaseRequest = {
          question: trimmedQuestion,
          category,
          expectedMaterialKeyword: materialKeyword.trim(),
          expectedKeywords,
          acceptance: acceptance.trim(),
          enabled,
        };
        await updateGoldenCase(initialCase.id, body);
        toast.success('回归用例已更新');
      }
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存回归用例失败');
    } finally {
      setSaving(false);
    }
  }, [
    mode,
    initialCase,
    question,
    category,
    materialKeyword,
    keywordsText,
    acceptance,
    enabled,
    onSaved,
  ]);

  return (
    <div
      className="modal-overlay"
      onClick={(e: React.MouseEvent<HTMLDivElement>) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-label={mode === 'create' ? '新建回归用例' : '编辑回归用例'}
      >
        <div className="modal-header">
          <div className="modal-title">
            {mode === 'create' ? '新建回归用例' : '编辑回归用例'}
          </div>
          <button
            type="button"
            className="modal-close"
            onClick={onClose}
            aria-label="关闭回归用例弹窗"
          >
            ×
          </button>
        </div>

        <div className="modal-body">
          <div className="link-form-field">
            <label className="link-form-label" htmlFor="golden-case-question">
              提问
            </label>
            <textarea
              id="golden-case-question"
              className="textarea"
              value={question}
              onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) =>
                setQuestion(e.target.value)
              }
              rows={3}
              maxLength={2000}
              aria-label="提问"
              placeholder="例如：R1125 有哪些网口？"
            />
          </div>

          <div className="link-form-field">
            <span className="link-form-label" id="golden-case-category-label">
              类别
            </span>
            <Select
              value={category}
              onValueChange={(value: string) => {
                if (isGoldenQaCategory(value)) setCategory(value);
              }}
            >
              <SelectTrigger
                style={{ width: '100%' }}
                aria-labelledby="golden-case-category-label"
              >
                <SelectValue placeholder="选择类别" />
              </SelectTrigger>
              <SelectContent>
                {GOLDEN_QA_CATEGORIES.map((item: GoldenQaCategory) => (
                  <SelectItem key={item} value={item}>
                    {GOLDEN_QA_CATEGORY_LABELS[item]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="link-form-field">
            <label
              className="link-form-label"
              htmlFor="golden-case-material-keyword"
            >
              期望来源关键字（可选）
            </label>
            <input
              id="golden-case-material-keyword"
              className="input"
              type="text"
              value={materialKeyword}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                setMaterialKeyword(e.target.value)
              }
              maxLength={200}
              aria-label="期望来源关键字"
              placeholder="例如：R1125 规格书"
            />
          </div>

          <div className="link-form-field">
            <label className="link-form-label" htmlFor="golden-case-keywords">
              期望关键词（逗号分隔）
            </label>
            <input
              id="golden-case-keywords"
              className="input"
              type="text"
              value={keywordsText}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                setKeywordsText(e.target.value)
              }
              aria-label="期望关键词，多个用逗号分隔"
              placeholder="例如：2.5G, RJ45, 千兆"
            />
          </div>

          <div className="link-form-field">
            <label className="link-form-label" htmlFor="golden-case-acceptance">
              验收标准（可选）
            </label>
            <textarea
              id="golden-case-acceptance"
              className="textarea"
              value={acceptance}
              onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) =>
                setAcceptance(e.target.value)
              }
              rows={3}
              maxLength={2000}
              aria-label="验收标准"
              placeholder="例如：必须逐字给出网口数量与速率，不得推断"
            />
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 'var(--app-space-sm)',
              fontSize: 14,
            }}
          >
            <Checkbox
              id="golden-case-enabled"
              aria-label="启用该用例"
              checked={enabled}
              onCheckedChange={(checked: boolean | 'indeterminate') =>
                setEnabled(checked === true)
              }
            />
            <span>启用该用例</span>
          </div>

          {error && <div className="error-banner">{error}</div>}
        </div>

        <div className="modal-footer">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            取消
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={saving}
            onClick={() => {
              void handleSave();
            }}
          >
            {saving ? '保存中…' : '保存'}
          </button>
        </div>
      </div>
    </div>
  );
};

const EvalPage = () => {
  const [cases, setCases] = useState<GoldenQaCase[]>([]);
  const [caseTotal, setCaseTotal] = useState(0);
  const [casePage, setCasePage] = useState(1);
  const [caseLoading, setCaseLoading] = useState(true);
  const [casesLoaded, setCasesLoaded] = useState(false);

  const [history, setHistory] = useState<GoldenQaRunHistoryItem[]>([]);
  const [historyTotal, setHistoryTotal] = useState(0);
  const [historyPage, setHistoryPage] = useState(1);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyLoaded, setHistoryLoaded] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [modalMode, setModalMode] = useState<FormMode | null>(null);
  const [editingCase, setEditingCase] = useState<GoldenQaCase | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<GoldenQaCase | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [runResult, setRunResult] = useState<GoldenQaRunResult | null>(null);

  const fetchCases = useCallback(async (): Promise<void> => {
    setCaseLoading(true);
    try {
      const result = await listGoldenCases({
        page: casePage,
        pageSize: CASE_PAGE_SIZE,
      });
      setCases(result.items);
      setCaseTotal(result.total);
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载回归集失败');
    } finally {
      setCaseLoading(false);
      setCasesLoaded(true);
    }
  }, [casePage]);

  const fetchHistory = useCallback(async (): Promise<void> => {
    setHistoryLoading(true);
    try {
      const result = await listGoldenRunHistory({
        page: historyPage,
        pageSize: HISTORY_PAGE_SIZE,
      });
      setHistory(result.items);
      setHistoryTotal(result.total);
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载回归历史失败');
    } finally {
      setHistoryLoading(false);
      setHistoryLoaded(true);
    }
  }, [historyPage]);

  useEffect(() => {
    void fetchCases();
  }, [fetchCases]);

  useEffect(() => {
    void fetchHistory();
  }, [fetchHistory]);

  const handleCaseSaved = useCallback((): void => {
    setModalMode(null);
    setEditingCase(null);
    void fetchCases();
  }, [fetchCases]);

  const handleToggleEnabled = useCallback(
    async (item: GoldenQaCase): Promise<void> => {
      setTogglingId(item.id);
      try {
        await updateGoldenCase(item.id, { enabled: !item.enabled });
        toast.success(item.enabled ? '已停用该用例' : '已启用该用例');
        await fetchCases();
      } catch (err) {
        setError(err instanceof Error ? err.message : '更新回归用例失败');
      } finally {
        setTogglingId(null);
      }
    },
    [fetchCases],
  );

  const handleDelete = useCallback(async (): Promise<void> => {
    const target = deleteTarget;
    if (!target) return;
    setDeleting(true);
    try {
      await deleteGoldenCase(target.id);
      toast.success('回归用例已删除');
      setDeleteTarget(null);
      await fetchCases();
    } catch (err) {
      setError(err instanceof Error ? err.message : '删除回归用例失败');
    } finally {
      setDeleting(false);
    }
  }, [deleteTarget, fetchCases]);

  const handleRun = useCallback(async (): Promise<void> => {
    setRunning(true);
    setError(null);
    try {
      const result = await runGoldenCases();
      setRunResult(result);
      if (result.failed === 0) {
        toast.success(`全部通过，共 ${result.total} 条用例`);
      } else {
        toast.error(`本轮 ${result.failed} 条未通过，共 ${result.total} 条用例`);
      }
      const historyResult = await listGoldenRunHistory({
        page: 1,
        pageSize: HISTORY_PAGE_SIZE,
      });
      setHistory(historyResult.items);
      setHistoryTotal(historyResult.total);
      setHistoryPage(1);
    } catch (err) {
      setError(err instanceof Error ? err.message : '运行回归集失败');
    } finally {
      setRunning(false);
    }
  }, []);

  const maxCasePage = Math.max(1, Math.ceil(caseTotal / CASE_PAGE_SIZE));
  const maxHistoryPage = Math.max(1, Math.ceil(historyTotal / HISTORY_PAGE_SIZE));

  return (
    <div className="materials-page">
      <div className="materials-container">
        <div className="page-header">
          <div>
            <div className="page-title">黄金回归集</div>
            <div className="page-subtitle">
              黄金回归集：每条用例由提问 + 期望证据来源 + 验收标准组成。每次改动后跑一轮，全部通过再提交。
            </div>
          </div>
          <div className="flex gap-sm" style={{ flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                setEditingCase(null);
                setModalMode('create');
              }}
            >
              新建用例
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={running}
              onClick={() => {
                void handleRun();
              }}
            >
              {running ? '运行中…' : '运行全部用例'}
            </button>
          </div>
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

        {running && (
          <div className="card" style={SECTION_STYLE} role="status">
            <div style={{ fontSize: 14, fontWeight: 600 }}>
              正在逐条运行回归用例，请稍候…
            </div>
            <div style={{ ...META_TEXT_STYLE, marginTop: 'var(--app-space-xs)' }}>
              当前共 {caseTotal} 条用例，运行期间请勿关闭页面。
            </div>
          </div>
        )}

        {runResult && !running && (
          <section className="card" style={SECTION_STYLE}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 'var(--app-space-md)',
                flexWrap: 'wrap',
              }}
            >
              <div style={SECTION_TITLE_STYLE}>本轮结果</div>
              <div style={META_TEXT_STYLE}>运行 ID：{runResult.runId}</div>
            </div>

            <div
              style={{
                display: 'flex',
                gap: 'var(--app-space-xl)',
                flexWrap: 'wrap',
                marginBottom: 'var(--app-space-md)',
              }}
            >
              <div>
                <div style={STAT_LABEL_STYLE}>总数</div>
                <div style={STAT_VALUE_STYLE}>{runResult.total}</div>
              </div>
              <div>
                <div style={STAT_LABEL_STYLE}>通过</div>
                <div
                  style={{ ...STAT_VALUE_STYLE, color: 'var(--app-color-primary)' }}
                >
                  {runResult.passed}
                </div>
              </div>
              <div>
                <div style={STAT_LABEL_STYLE}>失败</div>
                <div
                  style={{
                    ...STAT_VALUE_STYLE,
                    color:
                      runResult.failed > 0
                        ? 'var(--app-color-error)'
                        : 'var(--app-color-text-muted)',
                  }}
                >
                  {runResult.failed}
                </div>
              </div>
            </div>

            <div className="material-table-wrapper">
              <table className="material-table">
                <thead>
                  <tr>
                    <th>提问</th>
                    <th>结果</th>
                    <th>置信度</th>
                    <th>命中来源</th>
                    <th>失败明细</th>
                    <th>耗时 ms</th>
                  </tr>
                </thead>
                <tbody>
                  {runResult.items.map((item: GoldenQaRunItem) => (
                    <tr key={item.caseId}>
                      <td style={CELL_CLAMP_STYLE}>{item.question}</td>
                      <td>
                        <span
                          className={`badge ${
                            item.passed ? 'badge-ready' : 'badge-failed'
                          }`}
                        >
                          {item.passed ? '通过' : '失败'}
                        </span>
                      </td>
                      <td>{confidenceLabel(item.confidence)}</td>
                      <td style={CELL_CLAMP_STYLE}>
                        {item.matchedTitles.length > 0
                          ? item.matchedTitles.join('、')
                          : '—'}
                      </td>
                      <td style={CELL_CLAMP_STYLE}>
                        {item.passed ? '—' : item.detail}
                      </td>
                      <td>{item.durationMs}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        <section className="card" style={SECTION_STYLE}>
          <div style={SECTION_TITLE_STYLE}>用例管理</div>

          {caseLoading && !casesLoaded ? (
            <div className="material-table-wrapper" aria-hidden="true">
              <table className="material-table">
                <thead>
                  <tr>
                    <th>提问</th>
                    <th>类别</th>
                    <th>期望来源关键字</th>
                    <th>期望关键词</th>
                    <th>验收标准</th>
                    <th>启用状态</th>
                    <th>操作</th>
                  </tr>
                </thead>
                <tbody>
                  {[0, 1, 2].map((key: number) => (
                    <tr key={key}>
                      <td>
                        <div className="skeleton-bar" style={{ width: 200 }} />
                      </td>
                      <td>
                        <div className="skeleton-bar" style={{ width: 60 }} />
                      </td>
                      <td>
                        <div className="skeleton-bar" style={{ width: 110 }} />
                      </td>
                      <td>
                        <div className="skeleton-bar" style={{ width: 110 }} />
                      </td>
                      <td>
                        <div className="skeleton-bar" style={{ width: 140 }} />
                      </td>
                      <td>
                        <div className="skeleton-bar" style={{ width: 50 }} />
                      </td>
                      <td>
                        <div className="skeleton-bar" style={{ width: 90 }} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : cases.length === 0 && !error ? (
            <div className="empty-state">
              <div className="empty-state-icon">🧪</div>
              <div className="empty-state-text">暂无回归用例</div>
              <div className="empty-state-hint">
                新建用例后即可一键运行，用同一批提问验证检索与回答没有退化。
              </div>
            </div>
          ) : (
            <>
              <div className="material-table-wrapper">
                <table className="material-table">
                  <thead>
                    <tr>
                      <th>提问</th>
                      <th>类别</th>
                      <th>期望来源关键字</th>
                      <th>期望关键词</th>
                      <th>验收标准</th>
                      <th>启用状态</th>
                      <th>操作</th>
                    </tr>
                  </thead>
                  <tbody>
                    {cases.map((item: GoldenQaCase) => (
                      <tr key={item.id}>
                        <td style={CELL_CLAMP_STYLE}>{item.question}</td>
                        <td>{GOLDEN_QA_CATEGORY_LABELS[item.category]}</td>
                        <td style={CELL_CLAMP_STYLE}>
                          {item.expectedMaterialKeyword ?? '—'}
                        </td>
                        <td style={CELL_CLAMP_STYLE}>
                          {item.expectedKeywords.length > 0
                            ? item.expectedKeywords.join('、')
                            : '—'}
                        </td>
                        <td style={CELL_CLAMP_STYLE}>
                          {item.acceptance.trim() ? item.acceptance : '—'}
                        </td>
                        <td>
                          <span
                            className={`badge ${
                              item.enabled ? 'badge-ready' : 'badge-pending'
                            }`}
                          >
                            {item.enabled ? '已启用' : '已停用'}
                          </span>
                        </td>
                        <td>
                          <div className="material-table-actions">
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              onClick={() => {
                                setEditingCase(item);
                                setModalMode('edit');
                              }}
                            >
                              编辑
                            </button>
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              disabled={togglingId === item.id}
                              onClick={() => {
                                void handleToggleEnabled(item);
                              }}
                            >
                              {item.enabled ? '停用' : '启用'}
                            </button>
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              onClick={() => setDeleteTarget(item)}
                            >
                              删除
                            </button>
                          </div>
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
                  disabled={casePage <= 1 || caseLoading}
                  onClick={() =>
                    setCasePage((prev: number) => Math.max(1, prev - 1))
                  }
                >
                  上一页
                </button>
                <span className="pagination-info">
                  第 {casePage} / {maxCasePage} 页 · 共 {caseTotal} 条
                </span>
                <button
                  type="button"
                  className="pagination-btn"
                  disabled={casePage >= maxCasePage || caseLoading}
                  onClick={() => setCasePage((prev: number) => prev + 1)}
                >
                  下一页
                </button>
              </div>
            </>
          )}
        </section>

        <section className="card" style={SECTION_STYLE}>
          <div style={SECTION_TITLE_STYLE}>运行历史</div>

          {historyLoading && !historyLoaded ? (
            <div className="material-table-wrapper" aria-hidden="true">
              <table className="material-table">
                <thead>
                  <tr>
                    <th>运行时间</th>
                    <th>用例数</th>
                    <th>通过数</th>
                    <th>通过率</th>
                  </tr>
                </thead>
                <tbody>
                  {[0, 1, 2].map((key: number) => (
                    <tr key={key}>
                      <td>
                        <div className="skeleton-bar" style={{ width: 140 }} />
                      </td>
                      <td>
                        <div className="skeleton-bar" style={{ width: 40 }} />
                      </td>
                      <td>
                        <div className="skeleton-bar" style={{ width: 40 }} />
                      </td>
                      <td>
                        <div className="skeleton-bar" style={{ width: 50 }} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : history.length === 0 && !error ? (
            <div className="empty-state">
              <div className="empty-state-text">暂无运行记录</div>
              <div className="empty-state-hint">
                点击「运行全部用例」后会在这里留下每轮的通过情况。
              </div>
            </div>
          ) : (
            <>
              <div className="material-table-wrapper">
                <table className="material-table">
                  <thead>
                    <tr>
                      <th>运行时间</th>
                      <th>用例数</th>
                      <th>通过数</th>
                      <th>通过率</th>
                    </tr>
                  </thead>
                  <tbody>
                    {history.map((item: GoldenQaRunHistoryItem) => (
                      <tr key={item.runId}>
                        <td>{formatTime(item.createdAt)}</td>
                        <td>{item.total}</td>
                        <td>{item.passed}</td>
                        <td>{passRateText(item.passed, item.total)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="pagination">
                <button
                  type="button"
                  className="pagination-btn"
                  disabled={historyPage <= 1 || historyLoading}
                  onClick={() =>
                    setHistoryPage((prev: number) => Math.max(1, prev - 1))
                  }
                >
                  上一页
                </button>
                <span className="pagination-info">
                  第 {historyPage} / {maxHistoryPage} 页 · 共 {historyTotal} 条
                </span>
                <button
                  type="button"
                  className="pagination-btn"
                  disabled={historyPage >= maxHistoryPage || historyLoading}
                  onClick={() => setHistoryPage((prev: number) => prev + 1)}
                >
                  下一页
                </button>
              </div>
            </>
          )}
        </section>
      </div>

      {modalMode && (
        <GoldenCaseFormDialog
          mode={modalMode}
          initialCase={modalMode === 'edit' ? editingCase : null}
          onClose={() => {
            setModalMode(null);
            setEditingCase(null);
          }}
          onSaved={handleCaseSaved}
        />
      )}

      <AlertDialog
        open={deleteTarget !== null}
        onOpenChange={(open: boolean) => {
          if (!open) setDeleteTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>删除回归用例</AlertDialogTitle>
            <AlertDialogDescription>
              删除后该提问不再参与回归运行，历史运行记录不受影响。该操作不可撤销。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction
              disabled={deleting}
              onClick={() => {
                void handleDelete();
              }}
            >
              确认删除
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default EvalPage;
