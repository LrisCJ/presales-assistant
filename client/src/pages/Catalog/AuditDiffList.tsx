import { Link } from 'react-router-dom';

import type { CatalogDiffItem, CatalogDiffKind } from '@shared/api.interface';
import { CATALOG_DIFF_LABELS } from '@shared/api.interface';

interface AuditDiffListProps {
  diffs: CatalogDiffItem[];
}

const DIFF_HINTS: Record<CatalogDiffKind, string> = {
  matrix_only: '参数对比表里有、SKU 目录没收录，扫描后会进入上方候选清单。',
  sku_only: 'SKU 目录有该型号，参数对比表完全没有这个系列，需要人工在表里补列。',
  relation_pending: '从型号关系页导入的继承 / 同系列关系，等待确认。',
};

const DIFF_LINKS: Partial<Record<CatalogDiffKind, string>> = {
  relation_pending: '/catalog/models',
};

const AuditDiffList = ({ diffs }: AuditDiffListProps) => {
  const kinds: CatalogDiffKind[] = [
    'matrix_only',
    'sku_only',
    'relation_pending',
  ];

  return (
    <section className="space-y-4">
      <h2 className="scale-rule text-sm font-semibold text-foreground">
        三张表的差异
      </h2>
      {kinds.map((kind: CatalogDiffKind) => {
        const items: CatalogDiffItem[] = diffs.filter(
          (item: CatalogDiffItem) => item.kind === kind,
        );
        return (
          <div
            key={kind}
            className="rounded-lg border border-border bg-card p-5"
          >
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-sm font-medium text-foreground">
                {CATALOG_DIFF_LABELS[kind]}
              </p>
              <span className="tnum text-xs text-muted-foreground">
                {items.length} 条
              </span>
              {DIFF_LINKS[kind] ? (
                <Link
                  to={DIFF_LINKS[kind] as string}
                  className="ml-auto text-xs text-primary hover:underline"
                >
                  去处理
                </Link>
              ) : null}
            </div>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
              {DIFF_HINTS[kind]}
            </p>
            {items.length === 0 ? (
              <p className="mt-3 text-xs text-muted-foreground">
                这一类暂无差异
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-border">
                {items.map((item: CatalogDiffItem, index: number) => (
                  <li
                    key={`${kind}-${item.sku ?? item.model}-${index}`}
                    className="flex flex-wrap items-baseline gap-x-3 gap-y-1 py-2.5"
                  >
                    <span className="break-words text-sm text-foreground">
                      {item.model}
                    </span>
                    {item.sku ? (
                      <span className="tnum text-xs text-muted-foreground">
                        {item.sku}
                      </span>
                    ) : null}
                    <span className="break-words text-xs text-muted-foreground">
                      {item.detail}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        );
      })}
    </section>
  );
};

export default AuditDiffList;
