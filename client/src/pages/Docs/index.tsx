import { useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import {
  BookOpenText,
  Plus,
  RotateCcw,
  Search,
  SearchX,
  TriangleAlert,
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
import { Label } from '@/components/ui/label';
import {
  Pagination,
  PaginationContent,
  PaginationItem,
} from '@/components/ui/pagination';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import PageHeader from '@/components/presales/PageHeader';
import { useDocs } from '@/api/presales';
import { getApiErrorMessage } from '@/lib/api-error';
import {
  DOC_CATEGORIES,
  DOC_CATEGORY_LABELS,
  DOC_STATUSES,
  DOC_STATUS_LABELS,
  isDocCategory,
  isDocStatus,
} from '@shared/api.interface';
import type {
  DocCategory,
  DocListQuery,
  DocStatus,
  PresalesDoc,
} from '@shared/api.interface';

import DocCard from './DocCard';
import DocFormDialog from './DocFormDialog';

const PAGE_SIZE = 12;

type CategoryFilter = DocCategory | 'all';
type StatusFilter = DocStatus | 'all';

const DocCardSkeleton = () => (
  <div className="flex flex-col rounded-lg border border-border bg-card">
    <div className="flex flex-1 flex-col gap-3 p-5">
      <div className="flex items-center gap-2">
        <Skeleton className="h-4 w-16 rounded-full" />
        <Skeleton className="h-4 w-12 rounded-full" />
      </div>
      <div className="space-y-2">
        <Skeleton className="h-4 w-2/3" />
        <Skeleton className="h-3 w-full" />
        <Skeleton className="h-3 w-4/5" />
      </div>
      <div className="flex flex-wrap gap-1.5">
        <Skeleton className="h-4 w-16 rounded-full" />
        <Skeleton className="h-4 w-20 rounded-full" />
        <Skeleton className="h-4 w-14 rounded-full" />
      </div>
    </div>
    <div className="flex items-center justify-between gap-2 border-t border-border px-5 py-2.5">
      <Skeleton className="h-3 w-24" />
      <Skeleton className="h-6 w-24" />
    </div>
  </div>
);

const DocGridSkeleton = () => (
  <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
    {Array.from({ length: 6 }).map((_: unknown, index: number) => (
      <DocCardSkeleton key={`doc-skeleton-${index}`} />
    ))}
  </div>
);

const DocsPage = () => {
  const [keywordInput, setKeywordInput] = useState<string>('');
  const [keyword, setKeyword] = useState<string>('');
  const [category, setCategory] = useState<CategoryFilter>('all');
  const [status, setStatus] = useState<StatusFilter>('all');
  const [page, setPage] = useState<number>(1);
  const [formOpen, setFormOpen] = useState<boolean>(false);
  const [editingDoc, setEditingDoc] = useState<PresalesDoc | null>(null);

  const query = useMemo<DocListQuery>(
    () => ({
      page,
      pageSize: PAGE_SIZE,
      keyword: keyword || undefined,
      category: category === 'all' ? undefined : category,
      status: status === 'all' ? undefined : status,
    }),
    [page, keyword, category, status],
  );

  const { data, isLoading, isFetching, isError, error, refetch } =
    useDocs(query);

  const total: number = data?.total ?? 0;
  const items: PresalesDoc[] = data?.items ?? [];
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const rangeStart = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const rangeEnd = Math.min(page * PAGE_SIZE, total);
  const hasFilters: boolean =
    keyword.length > 0 || category !== 'all' || status !== 'all';

  const pageNumbers = useMemo<number[]>(() => {
    const start = Math.max(1, Math.min(page - 2, totalPages - 4));
    const end = Math.min(totalPages, start + 4);
    const pages: number[] = [];
    for (let current = start; current <= end; current += 1) {
      pages.push(current);
    }
    return pages;
  }, [page, totalPages]);

  useEffect(() => {
    if (!isLoading && total > 0 && page > totalPages) {
      setPage(totalPages);
    }
  }, [isLoading, total, page, totalPages]);

  const openCreate = () => {
    setEditingDoc(null);
    setFormOpen(true);
  };

  const openEdit = (doc: PresalesDoc) => {
    setEditingDoc(doc);
    setFormOpen(true);
  };

  const handleSearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setKeyword(keywordInput.trim());
    setPage(1);
  };

  const handleCategoryChange = (value: string) => {
    setCategory(isDocCategory(value) ? value : 'all');
    setPage(1);
  };

  const handleStatusChange = (value: string) => {
    setStatus(isDocStatus(value) ? value : 'all');
    setPage(1);
  };

  const handleResetFilters = () => {
    setKeywordInput('');
    setKeyword('');
    setCategory('all');
    setStatus('all');
    setPage(1);
  };

  const goToPage = (next: number) => {
    setPage(Math.min(Math.max(next, 1), totalPages));
  };

  const renderEmpty = () => {
    if (hasFilters) {
      return (
        <div className="rounded-lg border border-border bg-card">
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <SearchX className="size-6" />
              </EmptyMedia>
              <EmptyTitle>没有匹配的资料</EmptyTitle>
              <EmptyDescription>
                当前关键词与筛选条件下没有产品资料，换个关键词，或清除筛选查看全部资料。
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Button variant="outline" onClick={handleResetFilters}>
                <RotateCcw className="size-4" />
                清除筛选
              </Button>
            </EmptyContent>
          </Empty>
        </div>
      );
    }

    return (
      <div className="rounded-lg border border-border bg-card">
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <BookOpenText className="size-6" />
            </EmptyMedia>
            <EmptyTitle>还没有产品资料</EmptyTitle>
            <EmptyDescription>
              先录入一份产品技术资料，包含型号、关键参数、应用场景和常见问题，后续问答会引用它。
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button onClick={openCreate}>
              <Plus className="size-4" />
              新增第一份资料
            </Button>
          </EmptyContent>
        </Empty>
      </div>
    );
  };

  const renderList = () => {
    if (isLoading) return <DocGridSkeleton />;

    if (isError) {
      return (
        <Alert variant="destructive">
          <TriangleAlert className="size-4" />
          <AlertTitle>资料加载失败</AlertTitle>
          <AlertDescription>
            <p>{getApiErrorMessage(error, '暂时无法获取资料列表，请稍后重试。')}</p>
            <Button
              variant="outline"
              size="sm"
              className="mt-1"
              onClick={() => void refetch()}
              disabled={isFetching}
            >
              <RotateCcw className="size-3.5" />
              {isFetching ? '重试中…' : '重试'}
            </Button>
          </AlertDescription>
        </Alert>
      );
    }

    if (items.length === 0) return renderEmpty();

    return (
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {items.map((doc: PresalesDoc) => (
          <DocCard key={doc.id} doc={doc} onEdit={openEdit} />
        ))}
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="产品技术资料"
        description="维护机器人、边缘 AI 与传感器产品的技术参数、应用场景与常见问题，问答与方案生成都以这里为依据。"
        actions={
          <Button onClick={openCreate}>
            <Plus className="size-4" />
            新增资料
          </Button>
        }
      />

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <form
          onSubmit={handleSearch}
          className="flex w-full min-w-0 gap-2 lg:max-w-md"
        >
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              id="doc-keyword"
              aria-label="搜索产品资料"
              className="pl-8"
              placeholder="搜索产品名称、型号、简介或参数"
              maxLength={80}
              value={keywordInput}
              onChange={(event) => setKeywordInput(event.target.value)}
            />
          </div>
          <Button type="submit" variant="outline" aria-label="搜索">
            <Search className="size-4" />
            搜索
          </Button>
        </form>

        <div className="flex flex-wrap items-center gap-2">
          <Label htmlFor="doc-category" className="text-xs text-muted-foreground">
            分类
          </Label>
          <Select value={category} onValueChange={handleCategoryChange}>
            <SelectTrigger id="doc-category" size="sm" className="w-32">
              <SelectValue placeholder="全部分类" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">全部分类</SelectItem>
              {DOC_CATEGORIES.map((item: DocCategory) => (
                <SelectItem key={item} value={item}>
                  {DOC_CATEGORY_LABELS[item]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Label htmlFor="doc-status" className="text-xs text-muted-foreground">
            状态
          </Label>
          <Select value={status} onValueChange={handleStatusChange}>
            <SelectTrigger id="doc-status" size="sm" className="w-28">
              <SelectValue placeholder="全部状态" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">全部状态</SelectItem>
              {DOC_STATUSES.map((item: DocStatus) => (
                <SelectItem key={item} value={item}>
                  {DOC_STATUS_LABELS[item]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <p>
          共 <span className="tnum">{total}</span> 份资料
          {total > 0 ? (
            <>
              {' '}
              · 当前显示{' '}
              <span className="tnum">
                {rangeStart}–{rangeEnd}
              </span>
            </>
          ) : null}
        </p>
        {isFetching && !isLoading ? (
          <span className="tnum text-muted-foreground">正在刷新…</span>
        ) : null}
      </div>

      {renderList()}

      {!isLoading && !isError && total > PAGE_SIZE ? (
        <Pagination>
          <PaginationContent className="flex-wrap">
            <PaginationItem>
              <Button
                variant="ghost"
                size="sm"
                aria-label="上一页"
                disabled={page <= 1}
                onClick={() => goToPage(page - 1)}
              >
                上一页
              </Button>
            </PaginationItem>
            {pageNumbers.map((pageNumber: number) => (
              <PaginationItem key={`page-${pageNumber}`}>
                <Button
                  variant={pageNumber === page ? 'outline' : 'ghost'}
                  size="sm"
                  className="tnum min-w-9"
                  aria-label={`第 ${pageNumber} 页`}
                  aria-current={pageNumber === page ? 'page' : undefined}
                  onClick={() => goToPage(pageNumber)}
                >
                  {pageNumber}
                </Button>
              </PaginationItem>
            ))}
            <PaginationItem>
              <Button
                variant="ghost"
                size="sm"
                aria-label="下一页"
                disabled={page >= totalPages}
                onClick={() => goToPage(page + 1)}
              >
                下一页
              </Button>
            </PaginationItem>
          </PaginationContent>
        </Pagination>
      ) : null}

      <DocFormDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        doc={editingDoc}
      />
    </div>
  );
};

export default DocsPage;
