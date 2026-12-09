import { useMemo } from 'react';
import {
  Table,
  type TableColumnsType,
} from '@lark-apaas/client-toolkit/antd-table';

import { cn } from '@/lib/utils';
import { normalizeMatchText } from '@shared/text-match';
import type { MatrixModel, MatrixTableData } from '@shared/api.interface';

interface MatrixRow {
  key: string;
  groupName: string;
  paramName: string;
  values: Record<string, string>;
}

interface MatrixTableProps {
  data: MatrixTableData;
  keyword?: string;
}

const COLUMN_WIDTH = 208;
const MISSING_TEXT = '—';

const buildRows = (data: MatrixTableData): MatrixRow[] => {
  const valueMap: Map<string, string> = new Map(
    data.cells.map((cell) => [
      `${cell.productKey}\u0000${cell.groupName}\u0000${cell.paramName}`,
      cell.value,
    ]),
  );

  return data.paramKeys.map((key) => {
    const values: Record<string, string> = {};
    data.models.forEach((model: MatrixModel) => {
      values[model.productKey] =
        valueMap.get(
          `${model.productKey}\u0000${key.groupName}\u0000${key.paramName}`,
        ) ?? '';
    });
    return {
      key: `${key.groupName}\u0000${key.paramName}`,
      groupName: key.groupName,
      paramName: key.paramName,
      values,
    };
  });
};

const buildColumnTitle = (model: MatrixModel, keyword: string) => {
  const needle = normalizeMatchText(keyword);
  const hit = needle.length > 0
    ? model.variants.find(
        (variant) =>
          normalizeMatchText(variant.name).includes(needle) ||
          (variant.sku.length > 0 && variant.sku.includes(needle)),
      )
    : undefined;
  const title = hit && hit.name.length > 0 ? hit.name : model.model;
  const skus = hit && hit.sku.length > 0 ? [hit.sku] : model.skus;
  const series = hit && hit.name !== model.model ? model.model : '';

  return (
    <div className="space-y-0.5 py-0.5 text-left">
      <div
        className="line-clamp-2 text-[12px] font-medium leading-4 text-foreground"
        title={title}
      >
        {title}
      </div>
      {series.length > 0 ? (
        <div className="truncate text-[10px] font-normal text-muted-foreground">
          系列：{series}
        </div>
      ) : null}
      <div className="tnum text-[10px] font-normal text-muted-foreground">
        {skus.length > 0 ? `SKU ${skus.join(' / ')}` : '未登记 SKU'}
      </div>
    </div>
  );
};

const MatrixTable = ({ data, keyword = '' }: MatrixTableProps) => {
  const rows: MatrixRow[] = useMemo(() => buildRows(data), [data]);

  const columns: TableColumnsType<MatrixRow> = useMemo(() => {
    const groupSpan: Map<string, number> = new Map();
    const groupStart: Map<string, number> = new Map();
    rows.forEach((row: MatrixRow, index: number) => {
      groupSpan.set(row.groupName, (groupSpan.get(row.groupName) ?? 0) + 1);
      if (!groupStart.has(row.groupName)) {
        groupStart.set(row.groupName, index);
      }
    });

    const baseColumns: TableColumnsType<MatrixRow> = [
      {
        title: '参数分组',
        dataIndex: 'groupName',
        key: 'groupName',
        fixed: 'left',
        width: 116,
        onCell: (row: MatrixRow, index?: number) => {
          if (groupStart.get(row.groupName) === index) {
            return { rowSpan: groupSpan.get(row.groupName) ?? 1 };
          }
          return { rowSpan: 0 };
        },
        render: (group: string) => (
          <span className="text-[12px] font-medium text-foreground/80">
            {group.length > 0 ? group : '—'}
          </span>
        ),
      },
      {
        title: '参数',
        dataIndex: 'paramName',
        key: 'paramName',
        fixed: 'left',
        width: 196,
        render: (name: string) => (
          <span className="break-words text-[12px] text-foreground">{name}</span>
        ),
      },
    ];

    const modelColumns: TableColumnsType<MatrixRow> = data.models.map(
      (model: MatrixModel) => ({
        title: buildColumnTitle(model, keyword),
        key: model.productKey,
        width: COLUMN_WIDTH,
        render: (_: unknown, row: MatrixRow) => {
          const value = row.values[model.productKey] ?? '';
          if (value.length === 0) {
            return (
              <span
                className="text-[12px] text-muted-foreground/50"
                aria-label="表中无此项，视为不具备"
              >
                {MISSING_TEXT}
              </span>
            );
          }
          return (
            <span className="tnum break-words text-[12px] text-foreground/85">
              {value}
            </span>
          );
        },
      }),
    );

    return [...baseColumns, ...modelColumns];
  }, [data.models, keyword, rows]);

  return (
    <div className="overflow-hidden rounded-lg border border-border bg-card">
      <Table<MatrixRow>
        className={cn('[&_.ant-table-cell]:align-top')}
        columns={columns}
        dataSource={rows}
        rowKey="key"
        size="middle"
        bordered
        pagination={false}
        scroll={{ x: 'max-content', y: 560 }}
      />
    </div>
  );
};

export default MatrixTable;
