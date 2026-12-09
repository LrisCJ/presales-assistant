import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BookOpenText,
  MessagesSquare,
  RefreshCw,
  ScrollText,
  TriangleAlert,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import PageHeader from '@/components/presales/PageHeader';
import { useDocStats } from '@/api/presales';
import { getApiErrorMessage } from '@/lib/api-error';
import RecentRecords from './RecentRecords';

interface StatCardProps {
  label: string;
  value: number | undefined;
  loading: boolean;
  icon: LucideIcon;
  to: string;
}

interface QuickAction {
  to: string;
  label: string;
  description: string;
  icon: LucideIcon;
}

const QUICK_ACTIONS: QuickAction[] = [
  {
    to: '/knowledge/docs',
    label: '新增 / 查看产品资料',
    description: '录入型号、关键参数与应用场景，作为问答与方案的唯一依据。',
    icon: BookOpenText,
  },
  {
    to: '/chat',
    label: '客户技术提问',
    description: '贴上客户原话，基于技术资料给出带引用依据的回答。',
    icon: MessagesSquare,
  },
  {
    to: '/solution',
    label: '生成技术方案',
    description: '把客户需求整理成结构清晰、可直接交付的技术方案。',
    icon: ScrollText,
  },
];

const StatCard = ({ label, value, loading, icon: Icon, to }: StatCardProps) => (
  <Link
    to={to}
    className="group flex flex-col gap-3 rounded-lg border border-border bg-card p-5 transition-colors duration-200 hover:border-primary hover:bg-muted/50 focus-visible:ring-1 focus-visible:ring-ring focus-visible:outline-none"
  >
    <div className="flex items-center justify-between gap-2">
      <span className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
        <Icon className="size-4 shrink-0 text-primary" />
        <span className="truncate">{label}</span>
      </span>
      <ArrowRight className="size-4 shrink-0 text-muted-foreground/60 transition-colors duration-200 group-hover:text-primary" />
    </div>
    {loading ? (
      <Skeleton className="h-8 w-16" />
    ) : (
      <p className="tnum text-2xl text-foreground">
        {value === undefined ? '—' : value}
      </p>
    )}
  </Link>
);

const DashboardPage = () => {
  const { data: stats, isLoading, isError, error, refetch } = useDocStats();

  return (
    <div className="space-y-6">
      <PageHeader
        title="工作台"
        description="查产品参数、答客户技术问题、出技术方案，一条链路走完。"
        actions={
          <>
            <Button asChild variant="outline">
              <Link to="/knowledge/docs">查看资料库</Link>
            </Button>
            <Button asChild>
              <Link to="/chat">开始问答</Link>
            </Button>
          </>
        }
      />

      {isError ? (
        <Alert variant="destructive">
          <TriangleAlert />
          <AlertTitle>统计数据加载失败</AlertTitle>
          <AlertDescription>
            <span>{getApiErrorMessage(error, '请检查网络后重试')}</span>
            <Button
              variant="outline"
              size="sm"
              className="mt-2 w-fit"
              onClick={() => void refetch()}
            >
              <RefreshCw className="size-3.5" />
              重新加载
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard
          label="产品技术资料"
          value={stats?.docCount}
          loading={isLoading}
          icon={BookOpenText}
          to="/knowledge/docs"
        />
        <StatCard
          label="售前问答"
          value={stats?.questionCount}
          loading={isLoading}
          icon={MessagesSquare}
          to="/records?type=question"
        />
        <StatCard
          label="技术方案"
          value={stats?.solutionCount}
          loading={isLoading}
          icon={ScrollText}
          to="/records?type=solution"
        />
      </div>

      <section className="space-y-3">
        <h2 className="scale-rule text-sm font-medium text-foreground">快捷操作</h2>
        <div className="grid gap-4 sm:grid-cols-3">
          {QUICK_ACTIONS.map((action) => (
            <Link
              key={action.to}
              to={action.to}
              className="flex flex-col gap-2 rounded-lg border border-border bg-card p-5 transition-colors duration-200 hover:border-primary hover:bg-muted/50 focus-visible:ring-1 focus-visible:ring-ring focus-visible:outline-none"
            >
              <span className="flex items-center gap-2 text-sm font-medium text-foreground">
                <action.icon className="size-4 shrink-0 text-primary" />
                {action.label}
              </span>
              <span className="text-xs leading-5 text-muted-foreground">
                {action.description}
              </span>
            </Link>
          ))}
        </div>
      </section>

      <RecentRecords />
    </div>
  );
};

export default DashboardPage;
