import { useMemo, useState } from 'react';
import {
  CircleAlert,
  FileCheck2,
  RefreshCw,
  ShieldCheck,
  TriangleAlert,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { toast } from 'sonner';

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import PageHeader from '@/components/presales/PageHeader';
import {
  useConsistencyIssues,
  useConsistencySummary,
  useResolveConsistencyIssue,
} from '@/api/presales';
import { getApiErrorMessage } from '@/lib/api-error';
import type {
  ConsistencyIssue,
  ConsistencyIssueStatus,
  ConsistencyOrigin,
} from '@shared/api.interface';

import ConsistencyCheckPanel from './ConsistencyCheckPanel';
import ConsistencyIssueCard from './ConsistencyIssueCard';

type FilterStatus = Extract<
  ConsistencyIssueStatus,
  'pending' | 'auto_filled' | 'applied'
>;

const STATUS_TABS: { value: FilterStatus; label: string }[] = [
  { value: 'pending', label: '待确认冲突' },
  { value: 'auto_filled', label: '已自动补充' },
  { value: 'applied', label: '已按来源更新' },
];

const ORIGIN_TABS: { value: 'all' | ConsistencyOrigin; label: string }[] = [
  { value: 'all', label: '全部来源' },
  { value: 'doc', label: '资料库' },
  { value: 'faq', label: 'FAQ 库' },
];

const PAGE_SIZE = 10;

interface StatBlockProps {
  label: string;
  value: string | number;
  loading: boolean;
  icon: LucideIcon;
  hint: string;
}

const StatBlock = ({
  label,
  value,
  loading,
  icon: Icon,
  hint,
}: StatBlockProps) => (
  <div className="flex flex-col gap-2 rounded-lg border border-border bg-card p-5">
    <span className="flex items-center gap-2 text-xs text-muted-foreground">
      <Icon className="size-4 shrink-0 text-primary" />
      <span className="truncate">{label}</span>
    </span>
    {loading ? (
      <Skeleton className="h-7 w-16" />
    ) : typeof value === 'number' ? (
      <p className="tnum text-xl text-foreground">{value}</p>
    ) : (
      <p className="text-sm text-foreground">{value}</p>
    )}
    <p className="text-xs text-muted-foreground">{hint}</p>
  </div>
);

const EmptyState = ({ status }: { status: FilterStatus }) => {
  const text: Record<FilterStatus, { title: string; hint: string }> = {
    pending: {
      title: '暂无待确认冲突',
      hint: '选择产品发起检测后，资料库与商详页 / 参数对比表不一致的参数会出现在这里。',
    },
    auto_filled: {
      title: '近期没有自动补充记录',
      hint: '商详页、参数对比表或 FAQ 回答里有、资料库没涉及到的参数会直接补进资料，并记录在这里。',
    },
    applied: {
      title: '还没有按来源更新的记录',
      hint: '确认冲突时选择「采用来源值更新资料」，处理结果会留在这里。',
    },
  };
  const { title, hint } = text[status];
  return (
    <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed border-border bg-card/60 p-10 text-center">
      <ShieldCheck className="size-8 text-muted-foreground" />
      <p className="text-sm font-medium text-foreground">{title}</p>
      <p className="max-w-md text-xs text-muted-foreground">{hint}</p>
    </div>
  );
};

const ConsistencyPage = () => {
  const {
    data: summary,
    isLoading: summaryLoading,
    isError: summaryError,
  } = useConsistencySummary();
  const [status, setStatus] = useState<FilterStatus>('pending');
  const [origin, setOrigin] = useState<'all' | ConsistencyOrigin>('all');
  const [page, setPage] = useState(1);
  const {
    data: issueList,
    isLoading,
    isError,
    error,
    refetch,
    isFetching,
  } = useConsistencyIssues({
    status,
    origin: origin === 'all' ? undefined : origin,
    page,
    pageSize: PAGE_SIZE,
  });
  const resolve = useResolveConsistencyIssue();

  const items: ConsistencyIssue[] = issueList?.items ?? [];
  const total: number = issueList?.total ?? 0;
  const totalPages: number = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const lastCheckedText: string = useMemo(() => {
    const value: string | null | undefined = summary?.lastCheckedAt;
    if (!value) return '尚未检测';
    return value.slice(0, 16).replace('T', ' ');
  }, [summary?.lastCheckedAt]);

  const changeStatus = (next: FilterStatus): void => {
    setStatus(next);
    setPage(1);
  };

  const changeOrigin = (next: 'all' | ConsistencyOrigin): void => {
    setOrigin(next);
    setPage(1);
  };

  const handleResolve = (
    issue: ConsistencyIssue,
    action: 'accept' | 'keep',
  ): void => {
    resolve.mutate(
      { id: issue.id, body: { action } },
      {
        onSuccess: () => {
          if (issue.origin === 'faq') {
            toast.success(
              action === 'accept'
                ? '已归档：FAQ 已按资料修正'
                : '已归档：保留 FAQ 口径',
            );
            return;
          }
          toast.success(
            action === 'accept'
              ? '已按来源值更新资料'
              : '已保留资料库的值',
          );
        },
        onError: (resolveError: unknown) => {
          toast.error(getApiErrorMessage(resolveError, '处理失败，请稍后重试'));
        },
      },
    );
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="一致性检查"
        description="商详页、参数对比表、FAQ 回答与资料库多方比对：数值不一致的发出预警并指出位置，等你确认后再改资料；资料没涉及的新数据直接自动补进资料库，并保留来源。"
      />

      {summaryError ? (
        <Alert variant="destructive">
          <TriangleAlert className="size-4" />
          <AlertTitle>预警统计加载失败</AlertTitle>
          <AlertDescription>
            刷新页面重试，或稍后再查看待确认冲突数量。
          </AlertDescription>
        </Alert>
      ) : null}

      <div className="grid gap-4 md:grid-cols-3">
        <StatBlock
          label="待确认冲突"
          value={summary?.pendingConflicts ?? 0}
          loading={summaryLoading}
          icon={CircleAlert}
          hint="资料库与官方来源不一致，需要人工确认"
        />
        <StatBlock
          label="近 7 天自动补充"
          value={summary?.autoFilled ?? 0}
          loading={summaryLoading}
          icon={FileCheck2}
          hint="资料库原先没涉及、已直接写入的参数"
        />
        <StatBlock
          label="最近一次检测"
          value={lastCheckedText}
          loading={summaryLoading}
          icon={ShieldCheck}
          hint="检测结果只对本次抓取的页面数据有效"
        />
      </div>

      {(summary?.pendingConflicts ?? 0) > 0 ? (
        <Alert>
          <TriangleAlert className="size-4" />
          <AlertTitle>
            发现 {summary?.pendingConflicts} 处待确认冲突
            {(summary?.pendingFaqConflicts ?? 0) > 0
              ? `，其中 ${summary?.pendingFaqConflicts} 处来自 FAQ 回答`
              : ''}
          </AlertTitle>
          <AlertDescription>
            请在下方逐条确认：资料库冲突采用来源值会直接更新对应资料的技术参数，保留资料值则只记录处理结果；FAQ
            冲突需要到 FAQ 库修改回答后再归档。{' '}
            <Button
              variant="ghost"
              size="sm"
              className="h-auto p-0 text-xs text-primary hover:bg-transparent hover:underline"
              onClick={() =>
                document
                  .getElementById('issue-list')
                  ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
              }
            >
              查看待确认冲突
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}

      <ConsistencyCheckPanel onChecked={() => void refetch()} />

      <section id="issue-list" className="space-y-4">
        <div className="scale-rule flex flex-wrap items-center gap-3">
          <h2 className="text-sm font-semibold text-foreground">问题清单</h2>
          <div className="flex flex-wrap items-center gap-2">
            {STATUS_TABS.map((tab) => (
              <Button
                key={tab.value}
                size="sm"
                variant={status === tab.value ? 'default' : 'outline'}
                aria-pressed={status === tab.value}
                onClick={() => changeStatus(tab.value)}
              >
                {tab.label}
              </Button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-1">
            {ORIGIN_TABS.map((tab) => (
              <Button
                key={tab.value}
                size="sm"
                variant={origin === tab.value ? 'secondary' : 'ghost'}
                aria-pressed={origin === tab.value}
                onClick={() => changeOrigin(tab.value)}
              >
                {tab.label}
              </Button>
            ))}
          </div>
          <Button
            size="sm"
            variant="ghost"
            className="ml-auto"
            aria-label="刷新问题清单"
            disabled={isFetching}
            onClick={() => void refetch()}
          >
            <RefreshCw className={isFetching ? 'animate-spin' : ''} />
            刷新
          </Button>
        </div>

        {isLoading ? (
          <div className="space-y-3">
            {Array.from({ length: 3 }).map((_, index) => (
              <div
                key={index}
                className="rounded-lg border border-border bg-card p-5"
              >
                <Skeleton className="h-4 w-1/3" />
                <div className="mt-4 grid gap-3 md:grid-cols-2">
                  <Skeleton className="h-20 w-full" />
                  <Skeleton className="h-20 w-full" />
                </div>
              </div>
            ))}
          </div>
        ) : isError ? (
          <Alert variant="destructive">
            <TriangleAlert className="size-4" />
            <AlertTitle>问题清单加载失败</AlertTitle>
            <AlertDescription>
              {getApiErrorMessage(error, '请刷新页面重试')}
            </AlertDescription>
          </Alert>
        ) : items.length === 0 ? (
          <EmptyState status={status} />
        ) : (
          <div className="space-y-3">
            {items.map((issue: ConsistencyIssue) => (
              <ConsistencyIssueCard
                key={issue.id}
                issue={issue}
                resolving={
                  resolve.isPending &&
                  resolve.variables?.id === issue.id
                }
                onResolve={(action) => handleResolve(issue, action)}
              />
            ))}
          </div>
        )}

        {total > PAGE_SIZE ? (
          <div className="flex flex-wrap items-center gap-3">
            <p className="tnum text-xs text-muted-foreground">
              共 {total} 条，第 {page} / {totalPages} 页
            </p>
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant="outline"
                disabled={page <= 1}
                onClick={() => setPage((prev) => Math.max(1, prev - 1))}
              >
                上一页
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={page >= totalPages}
                onClick={() => setPage((prev) => prev + 1)}
              >
                下一页
              </Button>
            </div>
          </div>
        ) : null}
      </section>
    </div>
  );
};

export default ConsistencyPage;
