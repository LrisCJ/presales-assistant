import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Copy,
  ExternalLink,
  FolderOpen,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import dayjs from 'dayjs';
import { toast } from 'sonner';

import { useBoardLibrary, useSyncBoardLibrary } from '@/api/presales';
import PageHeader from '@/components/presales/PageHeader';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { getApiErrorMessage } from '@/lib/api-error';
import { cn } from '@/lib/utils';
import {
  BOARD_FILE_CATEGORY_LABELS,
  isBoardFileCategory,
  type BoardFileCategory,
  type BoardLibraryQuery,
  type BoardLibrarySyncResult,
  type BoardRepoFile,
} from '@shared/api.interface';
import { UniversalLink } from '@lark-apaas/client-toolkit/components/UniversalLink';

const SEARCH_DEBOUNCE_MS = 300;
const PAGE_SIZE = 30;
const ALL_OPTION = 'all';

const formatDateTime = (value: string): string =>
  dayjs(value).format('YYYY-MM-DD HH:mm');

const buildFileMeta = (file: BoardRepoFile): string => {
  const parts: string[] = [file.board];
  if (file.sku && file.sku.length > 0) parts.push(`SKU ${file.sku}`);
  if (file.ext && file.ext.length > 0) parts.push(file.ext.toUpperCase());
  return parts.join(' · ');
};

const FileRowSkeleton = () => (
  <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
    <div className="flex min-w-0 flex-1 items-start gap-3">
      <Skeleton className="h-5 w-14 shrink-0 rounded-full" />
      <div className="min-w-0 flex-1 space-y-2">
        <Skeleton className="h-4 w-2/3" />
        <Skeleton className="h-3 w-1/3" />
      </div>
    </div>
    <div className="flex shrink-0 items-center gap-2">
      <Skeleton className="h-8 w-16" />
      <Skeleton className="h-8 w-20" />
    </div>
  </div>
);

const FileListSkeleton = () => (
  <div className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">
    {Array.from({ length: 6 }).map((_: unknown, index: number) => (
      <FileRowSkeleton key={index} />
    ))}
  </div>
);

const BoardLibraryPage = () => {
  const [keyword, setKeyword] = useState('');
  const [appliedKeyword, setAppliedKeyword] = useState('');
  const [board, setBoard] = useState(ALL_OPTION);
  const [category, setCategory] = useState<BoardFileCategory | typeof ALL_OPTION>(
    ALL_OPTION,
  );
  const [page, setPage] = useState(1);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setAppliedKeyword(keyword.trim());
      setPage(1);
    }, SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [keyword]);

  const query: BoardLibraryQuery = useMemo(
    () => ({
      keyword: appliedKeyword,
      board: board === ALL_OPTION ? undefined : board,
      category: category === ALL_OPTION ? undefined : category,
      page,
      pageSize: PAGE_SIZE,
    }),
    [appliedKeyword, board, category, page],
  );

  const libraryQuery = useBoardLibrary(query);
  const syncMutation = useSyncBoardLibrary();

  const data = libraryQuery.data;
  const items: BoardRepoFile[] = data?.items ?? [];
  const total = data?.total ?? 0;
  const syncedAt = data?.syncedAt ?? null;
  const boards = data?.boards ?? [];
  const categories = data?.categories ?? [];
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const isFiltered =
    appliedKeyword.length > 0 ||
    board !== ALL_OPTION ||
    category !== ALL_OPTION;

  const handleKeywordSubmit = (): void => {
    setAppliedKeyword(keyword.trim());
    setPage(1);
  };

  const handleResetFilters = (): void => {
    setKeyword('');
    setAppliedKeyword('');
    setBoard(ALL_OPTION);
    setCategory(ALL_OPTION);
    setPage(1);
  };

  const handleCopy = async (file: BoardRepoFile): Promise<void> => {
    const target = file.downloadUrl ?? file.url;
    try {
      await navigator.clipboard.writeText(target);
      toast.success('下载链接已复制');
    } catch (error) {
      toast.error(getApiErrorMessage(error, '复制失败，请手动复制链接'));
    }
  };

  const handleSync = (): void => {
    syncMutation.mutate(undefined, {
      onSuccess: (result: BoardLibrarySyncResult) => {
        toast.success(`新增 ${result.inserted} 份，删除 ${result.removed} 份`);
      },
      onError: (error: unknown) => {
        toast.error('同步仓库失败', {
          description: getApiErrorMessage(error, '请稍后重试'),
        });
      },
    });
  };

  const syncedLabel =
    syncedAt === null
      ? '尚未同步过仓库'
      : `最近同步 ${formatDateTime(syncedAt)}`;

  return (
    <div className="space-y-6">
      <PageHeader
        title="开源资料"
        description={`来自 Seeed 开源硬件仓库 OSHW-Jetson-Series，含原理图 / 3D 模型 / 结构图 / 认证 / 数据表，共 ${total} 份文件`}
        actions={
          <Button
            type="button"
            onClick={handleSync}
            disabled={syncMutation.isPending}
          >
            <RefreshCw
              className={cn(
                syncMutation.isPending && 'animate-spin motion-reduce:animate-none',
              )}
            />
            {syncMutation.isPending ? '同步中…' : '同步仓库'}
          </Button>
        }
      />

      <p className="tnum text-xs text-muted-foreground">{syncedLabel}</p>

      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="relative w-full lg:max-w-md">
          <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={keyword}
            onChange={(event) => setKeyword(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') handleKeywordSubmit();
            }}
            placeholder="搜索文件名、载板或 SKU"
            aria-label="搜索文件名、载板或 SKU"
            className="pl-8 pr-8"
          />
          {keyword.length > 0 ? (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="清除搜索"
              onClick={() => setKeyword('')}
              className="absolute right-1 top-1/2 size-7 -translate-y-1/2 text-muted-foreground hover:text-foreground"
            >
              <X className="size-3.5" />
            </Button>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <Select
            value={board}
            onValueChange={(value: string) => {
              setBoard(value);
              setPage(1);
            }}
          >
            <SelectTrigger className="w-full sm:w-60" aria-label="按载板筛选">
              <SelectValue placeholder="全部载板" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL_OPTION}>全部载板</SelectItem>
              {boards.map((option) => (
                <SelectItem key={option.board} value={option.board}>
                  {`${option.board}（${option.count}）`}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select
            value={category}
            onValueChange={(value: string) => {
              setCategory(isBoardFileCategory(value) ? value : ALL_OPTION);
              setPage(1);
            }}
          >
            <SelectTrigger className="w-full sm:w-48" aria-label="按文件类型筛选">
              <SelectValue placeholder="全部类型" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL_OPTION}>全部类型</SelectItem>
              {categories.map((option) => (
                <SelectItem key={option.category} value={option.category}>
                  {`${option.label}（${option.count}）`}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {libraryQuery.isLoading ? <FileListSkeleton /> : null}

      {libraryQuery.isError ? (
        <Alert variant="destructive">
          <AlertCircle />
          <AlertTitle>仓库文件加载失败</AlertTitle>
          <AlertDescription>
            <p className="break-words">
              {getApiErrorMessage(
                libraryQuery.error,
                '无法读取开源资料列表，请稍后重试',
              )}
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="mt-2"
              onClick={() => void libraryQuery.refetch()}
            >
              重新加载
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}

      {!libraryQuery.isLoading && !libraryQuery.isError && total === 0 ? (
        <div className="rounded-lg border border-border bg-card">
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <FolderOpen className="size-6" />
              </EmptyMedia>
              <EmptyTitle>
                {isFiltered
                  ? '没有匹配的文件'
                  : syncedAt === null
                    ? '还没有同步仓库文件'
                    : '仓库里暂时没有文件'}
              </EmptyTitle>
              <EmptyDescription>
                {isFiltered
                  ? '换个关键字或载板试试。'
                  : syncedAt === null
                    ? '点右上角「同步仓库」从 OSHW-Jetson-Series 仓库拉取一次。'
                    : '点右上角「同步仓库」重新拉取一次。'}
              </EmptyDescription>
            </EmptyHeader>
            {isFiltered ? (
              <Button type="button" variant="outline" size="sm" onClick={handleResetFilters}>
                清除筛选
              </Button>
            ) : null}
          </Empty>
        </div>
      ) : null}

      {!libraryQuery.isLoading && !libraryQuery.isError && total > 0 ? (
        <>
          <div className="space-y-4">
            <h2 className="scale-rule text-[18px] font-semibold text-foreground">
              仓库文件
            </h2>
            <div className="rise divide-y divide-border overflow-hidden rounded-lg border border-border bg-card shadow-sm">
              {items.map((file: BoardRepoFile) => (
                <div
                  key={file.id}
                  className="flex flex-col gap-3 p-4 transition-colors duration-200 hover:bg-muted/40 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex min-w-0 flex-1 items-start gap-3">
                    <Badge
                      variant="outline"
                      className="mt-0.5 shrink-0 border-transparent bg-accent text-[11px] font-medium text-accent-foreground"
                    >
                      {BOARD_FILE_CATEGORY_LABELS[file.category]}
                    </Badge>
                    <div className="min-w-0 flex-1 space-y-1">
                      <p
                        className="truncate text-sm font-medium text-foreground"
                        title={file.fileName}
                      >
                        {file.fileName}
                      </p>
                      <p className="tnum break-words text-[11px] text-muted-foreground">
                        {buildFileMeta(file)}
                      </p>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2 sm:justify-end">
                    <Button asChild variant="outline" size="sm">
                      <UniversalLink to={file.url} target="_blank" rel="noreferrer">
                        <ExternalLink className="size-3.5" />
                        打开
                      </UniversalLink>
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      aria-label={`复制 ${file.fileName} 的下载链接`}
                      onClick={() => void handleCopy(file)}
                    >
                      <Copy className="size-3.5" />
                      复制链接
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4">
            <p className="tnum text-xs text-muted-foreground">
              第 {page} / {totalPages} 页 · 共 {total} 份
            </p>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={page <= 1}
                onClick={() => setPage((current: number) => Math.max(1, current - 1))}
              >
                <ChevronLeft className="size-3.5" />
                上一页
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={page >= totalPages}
                onClick={() =>
                  setPage((current: number) => Math.min(totalPages, current + 1))
                }
              >
                下一页
                <ChevronRight className="size-3.5" />
              </Button>
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
};

export default BoardLibraryPage;
