import type { FC } from 'react';
import { Check, ClipboardCheck, X } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import type { LinkCandidateSummary } from '@shared/api.interface';

interface StatCardProps {
  label: string;
  value: number;
  loading: boolean;
  icon: LucideIcon;
  hint: string;
  emphasize?: boolean;
  valueClassName?: string;
}

const StatCard: FC<StatCardProps> = ({
  label,
  value,
  loading,
  icon: Icon,
  hint,
  emphasize = false,
  valueClassName,
}: StatCardProps) => (
  <div
    className={cn(
      'flex flex-col gap-2 rounded-lg border bg-card p-5',
      emphasize
        ? 'border-status-pending/50 bg-status-pending-bg/40'
        : 'border-border',
    )}
  >
    <span className="flex items-center gap-2 text-xs text-muted-foreground">
      <Icon
        className={cn(
          'size-4 shrink-0',
          emphasize ? 'text-status-pending' : 'text-primary',
        )}
      />
      <span className="truncate">{label}</span>
    </span>
    {loading ? (
      <Skeleton className="h-8 w-16" />
    ) : (
      <p className={cn('tnum text-2xl font-medium', valueClassName)}>{value}</p>
    )}
    <p className="text-xs leading-5 text-muted-foreground">{hint}</p>
  </div>
);

interface StatsRowProps {
  summary: LinkCandidateSummary | undefined;
  loading: boolean;
}

const StatsRow: FC<StatsRowProps> = ({ summary, loading }) => {
  const pending: number = summary?.pending ?? 0;

  return (
    <div data-ai-section-type="card-stat" className="grid gap-4 md:grid-cols-3">
      <StatCard
        label="待审核"
        value={pending}
        loading={loading}
        icon={ClipboardCheck}
        hint="抓取到原文、还没进入资料库的候选"
        emphasize={pending > 0}
        valueClassName={pending > 0 ? 'text-status-pending' : undefined}
      />
      <StatCard
        label="已入库"
        value={summary?.approved ?? 0}
        loading={loading}
        icon={Check}
        hint="已审核通过并写入技术资料库"
        valueClassName="text-status-published"
      />
      <StatCard
        label="已驳回"
        value={summary?.rejected ?? 0}
        loading={loading}
        icon={X}
        hint="确认不需要收录的候选"
        valueClassName="text-status-risk"
      />
    </div>
  );
};

export default StatsRow;
