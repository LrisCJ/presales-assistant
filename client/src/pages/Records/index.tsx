import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ChevronLeft,
  ChevronRight,
  History,
  RefreshCw,
  Search,
  TriangleAlert,
  X,
} from 'lucide-react';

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
import { Input } from '@/components/ui/input';
import {
  Pagination,
  PaginationContent,
  PaginationItem,
} from '@/components/ui/pagination';
import { Skeleton } from '@/components/ui/skeleton';
import { Spinner } from '@/components/ui/spinner';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import PageHeader from '@/components/presales/PageHeader';
import RecordRow from './RecordRow';
import { useRecords } from '@/api/presales';
import { getApiErrorMessage } from '@/lib/api-error';
import {
  PRESALES_RECORD_TYPE_LABELS,
  isPresalesRecordType,
} from '@shared/api.interface';
import type { PresalesRecordType } from '@shared/api.interface';

const PAGE_SIZE = 10;

type TypeTabValue = 'all' | PresalesRecordType;

interface TypeTab {
  value: TypeTabValue;
  label: string;
}

const TYPE_TABS: TypeTab[] = [
  { value: 'all', label: '全部' },
  { value: 'question', label: PRESALES_RECORD_TYPE_LABELS.question },
  { value: 'solution', label: PRESALES_RECORD_TYPE_LABELS.solution },
];

const buildPageWindow = (current: number, totalPages: number): number[] => {
  const windowSize = Math.min(5, totalPages);
  let start = Math.max(1, current - Math.floor(windowSize / 2));
  const end = Math.min(totalPages, start + windowSize - 1);
  start = Math.max(1, end - windowSize + 1);
  return Array.from(
    { length: end - start + 1 },
    (_unused: unknown, index: number) => start + index,
  );
};

const RecordListSkeleton = () => (
  <ul className="divide-y divide-border">
    {Array.from({ length: 6 }).map((_unused: unknown, index: number) => (
      <li key={index} className="flex items-start gap-3 px-5 py-4">
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex items-center gap-2">
            <Skeleton className="h-5 w-16 rounded-full" />
            <Skeleton className="h-4 w-2/5" />
          </div>
          <Skeleton className="h-3 w-4/5" />
          <div className="flex items-center gap-4">
            <Skeleton className="h-3 w-20" />
            <Skeleton className="h-3 w-16" />
            <Skeleton className="h-3 w-24" />
          </div>
        </div>
        <Skeleton className="size-8 rounded-md" />
      </li>
    ))}
  </ul>
);

const RecordsPage = () => {
  const [searchParams, setSearchParams] = useSearchParams();

  const rawType = searchParams.get('type') ?? '';
  const activeType: TypeTabValue = isPresalesRecordType(rawType)
    ? rawType
    : 'all';
  const keyword = searchParams.get('keyword') ?? '';
  const rawPage = Number(searchParams.get('page') ?? '1');
  const page = Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1;

  const [keywordDraft, setKeywordDraft] = useState(keyword);

  useEffect(() => {
    setKeywordDraft(keyword);
  }, [keyword]);

  const updateParams = (next: {
    type?: TypeTabValue;
    keyword?: string;
    page?: number;
  }): void => {
    const nextType = next.type ?? activeType;
    const nextKeyword = (next.keyword ?? keyword).trim();
    const nextPage = next.page ?? 1;

    const params = new URLSearchParams();
    if (nextType !== 'all') params.set('type', nextType);
    if (nextKeyword) params.set('keyword', nextKeyword);
    if (nextPage > 1) params.set('page', String(nextPage));
    setSearchParams(params);
  };

  const { data, isLoading, isError, error, refetch, isFetching } = useRecords({
    type: activeType === 'all' ? undefined : activeType,
    keyword: keyword || undefined,
    page,
    pageSize: PAGE_SIZE,
  });

  const items = data?.items ?? [];
  const total = data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const hasKeyword = keyword.length > 0;

  const handleTabChange = (value: string): void => {
    const nextType: TypeTabValue = isPresalesRecordType(value) ? value : 'all';
    updateParams({ type: nextType, page: 1 });
  };

  const handleSearch = (): void => {
    updateParams({ keyword: keywordDraft, page: 1 });
  };

  const handleClearKeyword = (): void => {
    setKeywordDraft('');
    updateParams({ keyword: '', page: 1 });
  };

  const handleDeleted = (): void => {
    if (items.length <= 1 && page > 1) {
      updateParams({ page: page - 1 });
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="问答与方案记录"
        description="团队累积的客户问题与技术方案，可搜索复用，避免重复回答同一个问题。"
        actions={
          <>
            <Button asChild variant="outline">
              <Link to="/chat">回答问题</Link>
            </Button>
            <Button asChild>
              <Link to="/solution">生成技术方案</Link>
            </Button>
          </>
        }
      />

      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <Tabs
          value={activeType}
          onValueChange={handleTabChange}
          className="w-full md:w-auto"
        >
          <TabsList className="w-full md:w-fit">
            {TYPE_TABS.map((tab) => (
              <TabsTrigger
                key={tab.value}
                value={tab.value}
                className="data-[state=active]:bg-accent data-[state=active]:text-accent-foreground"
              >
                {tab.label}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>

        <div className="flex w-full items-center gap-2 md:w-auto">
          <Input
            value={keywordDraft}
            onChange={(event) => setKeywordDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') handleSearch();
            }}
            aria-label="搜索记录"
            placeholder="搜索标题、客户或内容"
            className="min-w-0 flex-1 md:w-64 md:flex-none"
          />
          <Button variant="outline" onClick={handleSearch}>
            <Search className="size-4" />
            搜索
          </Button>
          {hasKeyword ? (
            <Button
              variant="ghost"
              size="icon"
              aria-label="清除搜索条件"
              onClick={handleClearKeyword}
            >
              <X className="size-4" />
            </Button>
          ) : null}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        {isLoading ? (
          <Skeleton className="h-3 w-24" />
        ) : (
          <p className="text-xs text-muted-foreground">
            共 <span className="tnum text-foreground">{total}</span> 条记录
          </p>
        )}
        {isFetching && !isLoading ? (
          <span className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground">
            <Spinner className="size-3" />
            更新中
          </span>
        ) : null}
      </div>

      <div className="overflow-hidden rounded-lg border border-border bg-card">
        {isLoading ? <RecordListSkeleton /> : null}

        {!isLoading && isError ? (
          <div className="space-y-3 p-5">
            <Alert variant="destructive">
              <TriangleAlert />
              <AlertTitle>记录列表加载失败</AlertTitle>
              <AlertDescription>
                {getApiErrorMessage(error, '请检查网络后重试')}
              </AlertDescription>
            </Alert>
            <Button variant="outline" size="sm" onClick={() => void refetch()}>
              <RefreshCw className="size-3.5" />
              重新加载
            </Button>
          </div>
        ) : null}

        {!isLoading && !isError && items.length === 0 ? (
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <History className="size-6" />
              </EmptyMedia>
              <EmptyTitle>
                {hasKeyword ? '没有匹配的记录' : '暂无记录'}
              </EmptyTitle>
              <EmptyDescription>
                {hasKeyword
                  ? `没有标题、客户或内容包含「${keyword}」的记录，换个关键词或清除搜索后再看。`
                  : '在售前问答或方案生成里保存结果后，记录会出现在这里，方便团队复用。'}
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              {hasKeyword ? (
                <Button variant="outline" onClick={handleClearKeyword}>
                  清除搜索
                </Button>
              ) : (
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <Button asChild size="sm">
                    <Link to="/chat">回答问题</Link>
                  </Button>
                  <Button asChild size="sm" variant="outline">
                    <Link to="/solution">生成技术方案</Link>
                  </Button>
                </div>
              )}
            </EmptyContent>
          </Empty>
        ) : null}

        {!isLoading && !isError && items.length > 0 ? (
          <>
            <ul className="divide-y divide-border">
              {items.map((record) => (
                <RecordRow
                  key={record.id}
                  record={record}
                  onDeleted={handleDeleted}
                />
              ))}
            </ul>
            <div className="border-t border-border px-5 py-3">
              <Pagination className="mx-0 justify-between">
                <p className="text-xs text-muted-foreground">
                  第 <span className="tnum text-foreground">{page}</span> /{' '}
                  <span className="tnum text-foreground">{totalPages}</span> 页
                </p>
                <PaginationContent className="gap-1">
                  <PaginationItem>
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label="上一页"
                      disabled={page <= 1}
                      onClick={() => updateParams({ page: page - 1 })}
                    >
                      <ChevronLeft className="size-4" />
                      <span className="hidden sm:inline">上一页</span>
                    </Button>
                  </PaginationItem>
                  {buildPageWindow(page, totalPages).map((pageNumber) => (
                    <PaginationItem key={pageNumber} className="hidden sm:block">
                      <Button
                        variant={pageNumber === page ? 'outline' : 'ghost'}
                        size="icon"
                        aria-label={`第 ${pageNumber} 页`}
                        aria-current={pageNumber === page ? 'page' : undefined}
                        onClick={() => updateParams({ page: pageNumber })}
                        className={
                          pageNumber === page
                            ? 'border-primary font-medium text-primary'
                            : undefined
                        }
                      >
                        <span className="tnum">{pageNumber}</span>
                      </Button>
                    </PaginationItem>
                  ))}
                  <PaginationItem>
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label="下一页"
                      disabled={page >= totalPages}
                      onClick={() => updateParams({ page: page + 1 })}
                    >
                      <span className="hidden sm:inline">下一页</span>
                      <ChevronRight className="size-4" />
                    </Button>
                  </PaginationItem>
                </PaginationContent>
              </Pagination>
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
};

export default RecordsPage;
