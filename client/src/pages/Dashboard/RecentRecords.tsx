import { Link } from 'react-router-dom';
import dayjs from 'dayjs';
import { ArrowRight, History, RefreshCw, TriangleAlert } from 'lucide-react';

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import { Skeleton } from '@/components/ui/skeleton';
import { RecordTypeBadge } from '@/components/presales/badges';
import { useRecords } from '@/api/presales';
import { getApiErrorMessage } from '@/lib/api-error';

const RECENT_LIMIT = 5;

const formatRecordTime = (value: string): string =>
  dayjs(value).format('YYYY-MM-DD HH:mm');

const RecentRecordsSkeleton = () => (
  <ul className="divide-y divide-border">
    {Array.from({ length: RECENT_LIMIT }).map((_unused: unknown, index: number) => (
      <li
        key={index}
        className="flex flex-col gap-2 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
      >
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <Skeleton className="h-5 w-16 rounded-full" />
          <Skeleton className="h-4 w-1/2" />
        </div>
        <div className="flex items-center gap-4">
          <Skeleton className="h-3 w-20" />
          <Skeleton className="h-3 w-24" />
        </div>
      </li>
    ))}
  </ul>
);

const RecentRecordsBody = () => {
  const { data, isLoading, isError, error, refetch } = useRecords({
    pageSize: RECENT_LIMIT,
  });

  if (isLoading) return <RecentRecordsSkeleton />;

  if (isError) {
    return (
      <div className="space-y-3 p-5">
        <Alert variant="destructive">
          <TriangleAlert />
          <AlertTitle>最近记录加载失败</AlertTitle>
          <AlertDescription>
            {getApiErrorMessage(error, '请检查网络后重试')}
          </AlertDescription>
        </Alert>
        <Button variant="outline" size="sm" onClick={() => void refetch()}>
          <RefreshCw className="size-3.5" />
          重新加载
        </Button>
      </div>
    );
  }

  const items = data?.items ?? [];

  if (items.length === 0) {
    return (
      <Empty>
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <History className="size-6" />
          </EmptyMedia>
          <EmptyTitle>还没有任何记录</EmptyTitle>
          <EmptyDescription>
            在售前问答或方案生成里保存一次结果，最近的记录会出现在这里，方便团队直接复用。
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <Button asChild size="sm">
              <Link to="/chat">回答问题</Link>
            </Button>
            <Button asChild size="sm" variant="outline">
              <Link to="/solution">生成技术方案</Link>
            </Button>
          </div>
        </EmptyContent>
      </Empty>
    );
  }

  return (
    <ul className="divide-y divide-border">
      {items.map((record) => (
        <li
          key={record.id}
          className="flex flex-col gap-2 px-5 py-4 transition-colors duration-200 hover:bg-muted/50 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <RecordTypeBadge type={record.type} />
            <Link
              to={`/records/${record.id}`}
              className="min-w-0 text-sm font-medium break-words text-foreground underline-offset-4 hover:text-primary hover:underline"
            >
              {record.title}
            </Link>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
            <span className="max-w-[12rem] truncate">
              {record.customer ?? '未填写客户'}
            </span>
            <span className="tnum">{formatRecordTime(record.createdAt)}</span>
          </div>
        </li>
      ))}
    </ul>
  );
};

const RecentRecords = () => (
  <section className="space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="scale-rule text-sm font-medium text-foreground">最近记录</h2>
      <Button asChild variant="ghost" size="sm" className="text-muted-foreground">
        <Link to="/records">
          全部记录
          <ArrowRight className="size-3.5" />
        </Link>
      </Button>
    </div>
    <div className="overflow-hidden rounded-lg border border-border bg-card">
      <RecentRecordsBody />
    </div>
  </section>
);

export default RecentRecords;
