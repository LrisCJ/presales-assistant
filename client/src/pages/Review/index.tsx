import { useState } from 'react';
import type { FC } from 'react';
import { Link } from 'react-router-dom';
import {
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  RefreshCw,
  Search,
  TriangleAlert,
  X,
} from 'lucide-react';

import PageHeader from '@/components/presales/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  useLinkCandidateSummary,
  useLinkCandidates,
} from '@/api/presales';
import { getApiErrorMessage } from '@/lib/api-error';
import {
  LINK_CANDIDATE_STATUSES,
  LINK_CANDIDATE_STATUS_LABELS,
  isLinkCandidateStatus,
} from '@shared/api.interface';
import type {
  LinkCandidate,
  LinkCandidateStatus,
} from '@shared/api.interface';

import ApproveDialog from './ApproveDialog';
import CandidateCard from './CandidateCard';
import CandidateDetailDialog from './CandidateDetailDialog';
import RejectDialog from './RejectDialog';
import StatsRow from './StatsRow';

type StatusFilter = LinkCandidateStatus | 'all';

const PAGE_SIZE = 10;

const STATUS_FILTERS: { value: StatusFilter; label: string }[] = [
  { value: 'all', label: '全部' },
  ...LINK_CANDIDATE_STATUSES.map((value: LinkCandidateStatus) => ({
    value,
    label: LINK_CANDIDATE_STATUS_LABELS[value],
  })),
];

const isStatusFilter = (value: string): value is StatusFilter =>
  value === 'all' || isLinkCandidateStatus(value);

const CandidateCardSkeleton: FC = () => (
  <div className="rounded-lg border border-border bg-card p-5">
    <div className="flex flex-wrap items-center gap-2">
      <Skeleton className="h-5 w-16 rounded-full" />
      <Skeleton className="h-5 w-20 rounded-full" />
      <Skeleton className="ml-auto h-3 w-28" />
    </div>
    <Skeleton className="mt-4 h-4 w-1/3" />
    <Skeleton className="mt-3 h-3 w-2/3" />
    <Skeleton className="mt-2 h-3 w-1/2" />
    <div className="mt-4 flex flex-wrap gap-2">
      <Skeleton className="h-8 w-20" />
      <Skeleton className="h-8 w-24" />
      <Skeleton className="h-8 w-16" />
    </div>
  </div>
);

interface EmptyStateProps {
  filtered: boolean;
  onClear: () => void;
}

const EmptyState: FC<EmptyStateProps> = ({ filtered, onClear }) => (
  <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed border-border bg-card/60 p-10 text-center">
    <ClipboardCheck className="size-8 text-muted-foreground" />
    <p className="text-sm font-medium text-foreground">
      {filtered ? '没有符合条件的候选' : '暂无待审核资料'}
    </p>
    <p className="max-w-md text-xs leading-5 text-muted-foreground">
      {filtered
        ? '换个状态或关键词再试试，也可以清除筛选查看全部候选。'
        : '在售前问答里贴入官网商详链接提问，若该型号尚未收录，系统会自动抓取规格、出货清单与文档，登记到这里等审核。'}
    </p>
    {filtered ? (
      <Button type="button" variant="outline" size="sm" onClick={onClear}>
        清除筛选
      </Button>
    ) : (
      <Button asChild size="sm">
        <Link to="/chat">去问答页提一个问题</Link>
      </Button>
    )}
  </div>
);

const ReviewPage: FC = () => {
  const [status, setStatus] = useState<StatusFilter>('all');
  const [keywordInput, setKeywordInput] = useState<string>('');
  const [keyword, setKeyword] = useState<string>('');
  const [page, setPage] = useState<number>(1);

  const [detailCandidate, setDetailCandidate] = useState<LinkCandidate | null>(
    null,
  );
  const [approveCandidate, setApproveCandidate] =
    useState<LinkCandidate | null>(null);
  const [rejectCandidate, setRejectCandidate] = useState<LinkCandidate | null>(
    null,
  );

  const {
    data: summary,
    isLoading: summaryLoading,
  } = useLinkCandidateSummary();

  const {
    data: list,
    isLoading,
    isError,
    error,
    refetch,
    isFetching,
  } = useLinkCandidates({
    status: status === 'all' ? undefined : status,
    keyword: keyword.length > 0 ? keyword : undefined,
    page,
    pageSize: PAGE_SIZE,
  });

  const items: LinkCandidate[] = list?.items ?? [];
  const total: number = list?.total ?? 0;
  const totalPages: number = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const filtered: boolean = status !== 'all' || keyword.length > 0;

  const handleStatusChange = (value: string): void => {
    if (!isStatusFilter(value)) return;
    setStatus(value);
    setPage(1);
  };

  const handleSearch = (event: React.FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    setKeyword(keywordInput.trim());
    setPage(1);
  };

  const handleClear = (): void => {
    setKeywordInput('');
    setKeyword('');
    setStatus('all');
    setPage(1);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="待审核资料"
        description="问题里带了商详链接、但资料库还没收录的产品，会自动抓取页面原文登记在这里；审核通过后进入技术资料库，成为问答可引用的依据。"
      />

      <StatsRow summary={summary} loading={summaryLoading} />

      <section className="space-y-4">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <div className="scale-rule">
            <h2 className="text-sm font-semibold text-foreground">候选清单</h2>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-4">
            <Tabs value={status} onValueChange={handleStatusChange}>
              <TabsList>
                {STATUS_FILTERS.map(
                  (tab: { value: StatusFilter; label: string }) => (
                    <TabsTrigger key={tab.value} value={tab.value}>
                      {tab.label}
                    </TabsTrigger>
                  ),
                )}
              </TabsList>
            </Tabs>
            <form
              className="flex min-w-0 items-center gap-2"
              onSubmit={handleSearch}
            >
              <Input
                value={keywordInput}
                onChange={(event: React.ChangeEvent<HTMLInputElement>) =>
                  setKeywordInput(event.target.value)
                }
                placeholder="搜索产品名 / SKU / 最近提问"
                aria-label="搜索候选资料"
                className="h-9 min-w-0 flex-1 sm:w-60 sm:flex-none"
              />
              <Button type="submit" variant="outline" size="sm">
                <Search className="size-3.5" />
                搜索
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={keywordInput.length === 0 && !filtered}
                onClick={handleClear}
              >
                <X className="size-3.5" />
                清除
              </Button>
            </form>
          </div>
        </div>

        {isLoading ? (
          <div className="space-y-3">
            {Array.from({ length: 3 }).map((_, index: number) => (
              <CandidateCardSkeleton key={index} />
            ))}
          </div>
        ) : isError ? (
          <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed border-destructive/40 bg-destructive/5 p-10 text-center">
            <TriangleAlert className="size-8 text-destructive" />
            <p className="text-sm font-medium text-foreground">
              候选列表加载失败
            </p>
            <p className="max-w-md text-xs leading-5 break-words text-muted-foreground">
              {getApiErrorMessage(error, '请稍后重试，或刷新页面重新加载')}
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="mt-1"
              disabled={isFetching}
              onClick={() => void refetch()}
            >
              <RefreshCw className={isFetching ? 'animate-spin' : undefined} />
              重试
            </Button>
          </div>
        ) : items.length === 0 ? (
          <EmptyState filtered={filtered} onClear={handleClear} />
        ) : (
          <div data-ai-section-type="card-list" className="space-y-3">
            {items.map((candidate: LinkCandidate) => (
              <CandidateCard
                key={candidate.id}
                candidate={candidate}
                onOpenDetail={setDetailCandidate}
                onApprove={setApproveCandidate}
                onReject={setRejectCandidate}
              />
            ))}
          </div>
        )}

        {!isLoading && !isError && total > 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
            <span className="text-xs text-muted-foreground">
              共 <span className="tnum">{total}</span> 条
            </span>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={page <= 1 || isFetching}
                onClick={() => setPage((current: number) => current - 1)}
              >
                <ChevronLeft className="size-3.5" />
                上一页
              </Button>
              <span className="tnum text-xs text-muted-foreground">
                {page} / {totalPages}
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={page >= totalPages || isFetching}
                onClick={() => setPage((current: number) => current + 1)}
              >
                下一页
                <ChevronRight className="size-3.5" />
              </Button>
            </div>
          </div>
        ) : null}
      </section>

      <CandidateDetailDialog
        candidate={detailCandidate}
        open={detailCandidate !== null}
        onOpenChange={(open: boolean) => {
          if (!open) setDetailCandidate(null);
        }}
      />

      <ApproveDialog
        candidate={approveCandidate}
        open={approveCandidate !== null}
        onOpenChange={(open: boolean) => {
          if (!open) setApproveCandidate(null);
        }}
      />

      <RejectDialog
        candidate={rejectCandidate}
        open={rejectCandidate !== null}
        onOpenChange={(open: boolean) => {
          if (!open) setRejectCandidate(null);
        }}
      />
    </div>
  );
};

export default ReviewPage;
