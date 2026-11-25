// CSV 解析：首行表头，支持中文与英文两种表头，
// 支持引号包裹的字段（内含逗号、换行、转义双引号）。

import type { SkuImportRow } from '@shared/api.interface';

type ColumnKey =
  | 'sku'
  | 'productName'
  | 'productUrl'
  | 'productLine'
  | 'productStage'
  | 'team'
  | 'statusNote';

const COLUMN_LABELS: Record<ColumnKey, string> = {
  sku: 'SKU',
  productName: '产品名称',
  productUrl: '链接',
  productLine: '产品线',
  productStage: '产品阶段',
  team: '产品团队',
  statusNote: 'SKU 状态检测',
};

const REQUIRED_COLUMNS: ColumnKey[] = ['sku', 'productName'];

const HEADER_ALIASES: Record<string, ColumnKey> = {
  sku: 'sku',
  产品sku: 'sku',
  物料编码: 'sku',
  productname: 'productName',
  产品名称: 'productName',
  产品名: 'productName',
  producturl: 'productUrl',
  链接: 'productUrl',
  商详页: 'productUrl',
  商详页链接: 'productUrl',
  产品链接: 'productUrl',
  productline: 'productLine',
  产品线: 'productLine',
  productstage: 'productStage',
  产品阶段: 'productStage',
  team: 'team',
  产品团队: 'team',
  团队: 'team',
  statusnote: 'statusNote',
  sku状态检测: 'statusNote',
  状态检测: 'statusNote',
};

const normalizeHeader = (value: string): string =>
  value
    .replace(/^\uFEFF/, '')
    .trim()
    .toLowerCase()
    .replace(/[\s_\-]+/g, '');

/** 按 RFC 4180 规则切分为单元格矩阵，支持引号内的逗号与换行 */
const parseCsvCells = (text: string): string[][] => {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (inQuotes) {
      if (char === '"') {
        if (text[index + 1] === '"') {
          field += '"';
          index += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += char;
      }
      continue;
    }
    if (char === '"') {
      inQuotes = true;
      continue;
    }
    if (char === ',') {
      row.push(field);
      field = '';
      continue;
    }
    if (char === '\r') continue;
    if (char === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
      continue;
    }
    field += char;
  }

  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return rows;
};

export const parseSkuCsv = (
  text: string,
): { rows: SkuImportRow[]; errors: string[] } => {
  const errors: string[] = [];
  const source = text.replace(/^\uFEFF/, '');
  const cellRows: string[][] = parseCsvCells(source)
    .map((cells: string[]) => cells.map((cell: string) => cell.trim()))
    .filter((cells: string[]) => cells.some((cell: string) => cell !== ''));

  if (cellRows.length === 0) {
    return { rows: [], errors: ['内容为空，请先粘贴含表头的 CSV'] };
  }

  const headerIndexes = new Map<ColumnKey, number>();
  cellRows[0].forEach((header: string, index: number) => {
    const key = HEADER_ALIASES[normalizeHeader(header)];
    if (key !== undefined && !headerIndexes.has(key)) {
      headerIndexes.set(key, index);
    }
  });

  const missingColumns = REQUIRED_COLUMNS.filter(
    (key: ColumnKey) => !headerIndexes.has(key),
  );
  if (missingColumns.length > 0) {
    errors.push(
      `表头缺少${missingColumns
        .map((key: ColumnKey) => `「${COLUMN_LABELS[key]}」`)
        .join('、')}列，首行需包含 SKU 与产品名称`,
    );
    return { rows: [], errors };
  }

  const rows: SkuImportRow[] = [];
  const rowIndexBySku = new Map<string, number>();

  cellRows.slice(1).forEach((cells: string[], offset: number) => {
    const lineNumber = offset + 2;
    const read = (key: ColumnKey): string => {
      const index = headerIndexes.get(key);
      if (index === undefined) return '';
      return cells[index] ?? '';
    };

    const sku = read('sku');
    const productName = read('productName');

    const missingFields: string[] = [];
    if (!sku) missingFields.push(COLUMN_LABELS.sku);
    if (!productName) missingFields.push(COLUMN_LABELS.productName);
    if (missingFields.length > 0) {
      errors.push(`第 ${lineNumber} 行：缺少${missingFields.join('、')}`);
      return;
    }

    const row: SkuImportRow = { sku, productName };
    const productUrl = read('productUrl');
    const productLine = read('productLine');
    const productStage = read('productStage');
    const team = read('team');
    const statusNote = read('statusNote');
    if (productUrl) row.productUrl = productUrl;
    if (productLine) row.productLine = productLine;
    if (productStage) row.productStage = productStage;
    if (team) row.team = team;
    if (statusNote) row.statusNote = statusNote;

    const skuKey = sku.toLowerCase();
    const existingIndex = rowIndexBySku.get(skuKey);
    if (existingIndex !== undefined) {
      rows[existingIndex] = row;
      errors.push(`第 ${lineNumber} 行：SKU ${sku} 重复，已使用本行数据`);
      return;
    }
    rowIndexBySku.set(skuKey, rows.length);
    rows.push(row);
  });

  return { rows, errors };
};
