import { Link } from 'react-router-dom';
import dayjs from 'dayjs';
import { ArrowRight, History } from 'lucide-react';

import { RecordTypeBadge } from '@/components/presales/badges';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useRecords } from '@/api/presales';
import type { PresalesRecordSummary } from '@shared/api.interface';

const RecentSolutions = () => {
  const { data, isLoading, isError, refetch } = useRecords({
    type: 'solution',
    page: 1,
    pageSize: 3,
  });

  const items: PresalesRecordSummary[] = data?.items ?? [];

  return (
    <section className="rounded-lg border border-border bg-card p-5 shadow-sm">
      <div className="flex items-center justify-between gap-3">
        <p className="scale-rule text-xs font-medium text-foreground">最近方案</p>
        <Button asChild variant="ghost" size="sm">
          <Link to="/records">
            全部记录
            <ArrowRight className="size-4" />
          </Link>
        </Button>
      </div>

      {isLoading ? (
        <div className="mt-4 space-y-2">
          {[0, 1, 2].map((row: number) => (
            <div
              key={row}
              className="space-y-2 rounded-md border border-border px-3 py-3"
            >
              <Skeleton className="h-4 w-2/5" />
              <Skeleton className="h-3 w-3/5" />
            </div>
          ))}
        </div>
      ) : isError ? (
        <div className="mt-4 flex items-center justify-between gap-3 rounded-md border border-dashed border-border px-3 py-3 text-xs text-muted-foreground">
          <span>最近方案加载失败</span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void refetch()}
          >
            重试
          </Button>
        </div>
      ) : items.length === 0 ? (
        <div className="mt-4 flex items-center gap-2 rounded-md border border-dashed border-border px-3 py-6 text-xs text-muted-foreground">
          <History className="size-4 shrink-0" />
          还没有保存过技术方案，生成并保存后会出现在这里。
        </div>
      ) : (
        <ul className="mt-4 space-y-2">
          {items.map((item: PresalesRecordSummary) => (
            <li key={item.id}>
              <Link
                to={`/records/${item.id}`}
                className="block rounded-md border border-border px-3 py-3 transition-colors duration-200 hover:border-primary/40 hover:bg-muted"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <RecordTypeBadge type={item.type} />
                  <span className="min-w-0 flex-1 truncate text-sm font-medium text-foreground">
                    {item.title}
                  </span>
                  <span className="tnum text-[11px] text-muted-foreground">
                    {dayjs(item.createdAt).format('YYYY-MM-DD HH:mm')}
                  </span>
                </div>
                <p className="mt-1 line-clamp-2 break-words text-xs leading-5 text-muted-foreground">
                  {item.customer ? `${item.customer} · ` : ''}
                  {item.preview}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
};

export default RecentSolutions;
