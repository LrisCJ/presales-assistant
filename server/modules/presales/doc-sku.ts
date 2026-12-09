export interface SkuCatalogRow {
  sku: string;
  productName: string;
  productStage: string | null;
}

const VARIANT_PATTERN =
  /定制|custom|w\/o|without|adapter|kit|ssd|\d+\s*tb\b|for /i;

const normalize = (value: string): string =>
  value.toLowerCase().replace(/\s+/g, ' ').trim();

const startsWithModel = (productName: string, model: string): boolean => {
  const name = normalize(productName);
  const prefix = normalize(model);
  if (prefix.length === 0 || !name.startsWith(prefix)) return false;
  const rest = name.slice(prefix.length);
  return rest.length === 0 || /^[\s\-–—(（]/.test(rest);
};

/**
 * 一个型号在 SKU 目录里常有多个变体（定制、无电源适配器、2TB 等），
 * 这里取量产、命名最接近型号本身的那条作为主 SKU；匹配不到返回 null，
 * 宁可不显示也不给客户一个错位的编号。
 */
export const pickPrimarySku = (
  model: string | null,
  rows: SkuCatalogRow[],
): string | null => {
  const key = model?.trim() ?? '';
  if (key.length < 3) return null;

  const candidates: SkuCatalogRow[] = rows.filter((row: SkuCatalogRow) =>
    startsWithModel(row.productName, key),
  );
  if (candidates.length === 0) return null;

  const massProduction: SkuCatalogRow[] = candidates.filter(
    (row: SkuCatalogRow) => (row.productStage ?? '').toUpperCase() === 'MP',
  );
  const pool: SkuCatalogRow[] =
    massProduction.length > 0 ? massProduction : candidates;

  const standard: SkuCatalogRow[] = pool.filter(
    (row: SkuCatalogRow) => !VARIANT_PATTERN.test(row.productName),
  );
  const ranked: SkuCatalogRow[] = [...(standard.length > 0 ? standard : pool)].sort(
    (a: SkuCatalogRow, b: SkuCatalogRow) =>
      a.productName.length - b.productName.length,
  );
  return ranked[0]?.sku ?? null;
};
