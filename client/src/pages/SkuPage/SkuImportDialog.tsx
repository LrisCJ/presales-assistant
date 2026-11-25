import { useMemo, useState, type CSSProperties } from 'react';
import type { SkuImportResult, SkuImportRow } from '@shared/api.interface';
import { importSkus } from '@/api';
import { getApiErrorMessage } from '@/utils/api-error';
import { parseSkuCsv } from './csv';

interface SkuImportDialogProps {
  onClose: () => void;
  onImported: (result: SkuImportResult) => void;
}

const errorListStyle: CSSProperties = {
  margin: 'var(--app-space-sm) 0 0',
  padding: 'var(--app-space-sm) var(--app-space-md) var(--app-space-sm) var(--app-space-xl)',
  border: '1px solid var(--app-color-border)',
  borderRadius: 'var(--app-radius-md)',
  background: 'var(--app-color-bg-alt)',
  fontSize: 13,
  lineHeight: 1.6,
  color: 'var(--app-color-text-secondary)',
  maxHeight: 160,
  overflowY: 'auto',
};

const PLACEHOLDER = [
  'SKU,产品名称,链接,产品线,产品阶段,产品团队,SKU 状态检测',
  '示例-SKU,示例产品名称,https://example.com,示例产品线,示例产品阶段,示例团队,示例状态说明',
].join('\n');

const SkuImportDialog: React.FC<SkuImportDialogProps> = ({
  onClose,
  onImported,
}) => {
  const [text, setText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const parsed = useMemo(
    () =>
      text.trim() === ''
        ? { rows: [] as SkuImportRow[], errors: [] as string[] }
        : parseSkuCsv(text),
    [text],
  );

  const handleSubmit = async (): Promise<void> => {
    if (submitting || parsed.rows.length === 0) return;
    setSubmitting(true);
    setError('');
    try {
      const result = await importSkus(parsed.rows);
      onImported(result);
    } catch (err) {
      setError(getApiErrorMessage(err, '导入 SKU 数据失败'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="modal-overlay"
      onClick={(event: React.MouseEvent<HTMLDivElement>) => {
        if (event.target === event.currentTarget && !submitting) onClose();
      }}
    >
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-label="导入 SKU 数据"
      >
        <div className="modal-header">
          <div className="modal-title">导入 SKU 数据</div>
          <button
            type="button"
            className="modal-close"
            onClick={onClose}
            disabled={submitting}
            aria-label="关闭导入弹窗"
          >
            ×
          </button>
        </div>

        <div className="modal-body">
          <p className="page-subtitle">
            从表格复制粘贴 CSV 内容，首行为表头。支持中文表头（SKU,产品名称,链接,产品线,产品阶段,产品团队,SKU
            状态检测）与英文表头（sku,productName,productUrl,productLine,productStage,team,statusNote）；
            字段含逗号或换行时用英文双引号包裹。相同 SKU 会更新已有记录。
          </p>

          <textarea
            className="textarea import-textarea"
            value={text}
            onChange={(event: React.ChangeEvent<HTMLTextAreaElement>) =>
              setText(event.target.value)
            }
            placeholder={PLACEHOLDER}
            aria-label="粘贴 CSV 内容"
            rows={10}
            disabled={submitting}
          />

          <div className="pagination-info" style={{ marginTop: 'var(--app-space-sm)' }}>
            已解析 {parsed.rows.length} 条有效数据
            {parsed.errors.length > 0
              ? ` · ${parsed.errors.length} 条提示`
              : ''}
          </div>

          {parsed.errors.length > 0 ? (
            <ul aria-label="CSV 解析提示" style={errorListStyle}>
              {parsed.errors.map((message: string, index: number) => (
                <li key={`${index}-${message}`}>{message}</li>
              ))}
            </ul>
          ) : null}

          {error ? (
            <div className="error-banner" style={{ marginTop: 'var(--app-space-md)' }}>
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
        </div>

        <div className="modal-footer">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onClose}
            disabled={submitting}
          >
            取消
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={submitting || parsed.rows.length === 0}
            onClick={() => {
              void handleSubmit();
            }}
          >
            {submitting ? '导入中…' : `导入 ${parsed.rows.length} 条`}
          </button>
        </div>
      </div>
    </div>
  );
};

export default SkuImportDialog;
