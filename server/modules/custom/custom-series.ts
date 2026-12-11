/** reComputer 的六个正式系列，数组顺序即结果展示优先级 */
export const CUSTOM_SERIES = [
  'super',
  'mini',
  'robotics',
  'industrial',
  'rugged',
  'classic',
] as const;

export type CustomSeries = (typeof CUSTOM_SERIES)[number];

export const CUSTOM_SERIES_LABELS: Record<CustomSeries, string> = {
  super: 'Super',
  mini: 'Mini',
  robotics: 'Robotics',
  industrial: 'Industrial',
  rugged: 'Rugged',
  classic: 'Classic',
};

const UNMATCHED_RANK = CUSTOM_SERIES.length;

const SERIES_PATTERN =
  /recomputer[\s_-]+(super|mini|robotics|industrial|rugged|classic)\b/i;

/** 只认「reComputer <系列>」这种官方命名，避免 Super Mode NOT Supported 之类的描述被当成 Super 系列 */
export const detectProductSeries = (
  productName: string,
): CustomSeries | null => {
  const match = productName.match(SERIES_PATTERN);
  if (!match) return null;
  const value: string = match[1].toLowerCase();
  const found: CustomSeries | undefined = CUSTOM_SERIES.find(
    (series: CustomSeries) => series === value,
  );
  return found ?? null;
};

export const seriesPriority = (productName: string): number => {
  const series: CustomSeries | null = detectProductSeries(productName);
  return series ? CUSTOM_SERIES.indexOf(series) : UNMATCHED_RANK;
};

/** 六个系列按 super → classic 依次靠前，其余结果保持原有相对顺序 */
export const sortBySeriesPriority = <T extends { productName: string }>(
  rows: T[],
): T[] =>
  rows
    .map((row: T, index: number) => ({
      row,
      index,
      rank: seriesPriority(row.productName),
    }))
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .map((item) => item.row);
