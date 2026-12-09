import { NavLink, Outlet } from 'react-router-dom';
import { RefreshCw } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useConsistencySummary, useFaqConflictCheck } from '@/api/presales';
import { getApiErrorMessage } from '@/lib/api-error';
import { cn } from '@/lib/utils';
import type { FaqConflictCheckResult } from '@shared/api.interface';

const TABS: { to: string; label: string }[] = [
  { to: 'docs', label: '资料库' },
  { to: 'review', label: '待审核' },
  { to: 'consistency', label: '冲突与补充' },
  { to: 'materials', label: '材料管理' },
  { to: 'library', label: '开源资料' },
];

const KnowledgeLayout = () => {
  const { data: summary, isLoading } = useConsistencySummary();
  const faqCheck = useFaqConflictCheck();

  const runLearn = (): void => {
    faqCheck.mutate(undefined, {
      onSuccess: (result: FaqConflictCheckResult) => {
        const parts: string[] = [
          `核对 ${result.checked} 条 FAQ`,
          result.autoFilled > 0
            ? `补充 ${result.autoFilled} 项参数`
            : '没有新的缺失参数',
          `冲突 ${result.conflicts.length} 处`,
        ];
        toast.success(parts.join('，'));
      },
      onError: (error: unknown) => {
        toast.error(getApiErrorMessage(error, '自动学习失败，请稍后重试'));
      },
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <span className="scale-rule text-sm font-semibold text-foreground">
          资料中心
        </span>
        <nav className="flex flex-wrap gap-1" aria-label="资料中心分区">
          {TABS.map((tab: { to: string; label: string }) => (
            <NavLink
              key={tab.to}
              to={tab.to}
              className={({ isActive }: { isActive: boolean }) =>
                cn(
                  'rounded-md px-3 py-1.5 text-xs transition-colors duration-200',
                  isActive
                    ? 'bg-secondary font-medium text-secondary-foreground'
                    : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                )
              }
            >
              {tab.label}
            </NavLink>
          ))}
        </nav>
      </div>

      <section className="flex flex-wrap items-start gap-4 rounded-lg border border-border bg-card p-5">
        <div className="min-w-0 flex-1 space-y-1.5">
          <p className="text-sm font-medium text-foreground">资料自动学习</p>
          <p className="text-xs leading-relaxed text-muted-foreground">
            资料库、商详页、参数对比表与 FAQ
            库互相对账：数值不一致的留给你确认；资料库没涉及的新参数直接补进对应资料，并记录来源可供追溯。
          </p>
          {isLoading ? (
            <Skeleton className="h-4 w-64" />
          ) : (
            <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
              <span>
                待确认冲突{' '}
                <b className="tnum font-medium text-foreground">
                  {summary?.pendingConflicts ?? 0}
                </b>{' '}
                处
                {(summary?.pendingFaqConflicts ?? 0) > 0
                  ? `（其中 FAQ ${summary?.pendingFaqConflicts} 处）`
                  : ''}
              </span>
              <span>
                近 7 天自动补充{' '}
                <b className="tnum font-medium text-foreground">
                  {summary?.autoFilled ?? 0}
                </b>{' '}
                项
              </span>
            </p>
          )}
        </div>
        <Button onClick={runLearn} disabled={faqCheck.isPending}>
          <RefreshCw className={faqCheck.isPending ? 'animate-spin' : ''} />
          {faqCheck.isPending ? '正在核对 FAQ' : '核对最近收录的 FAQ'}
        </Button>
      </section>

      <Outlet />
    </div>
  );
};

export default KnowledgeLayout;
