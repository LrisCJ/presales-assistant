import { useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  ClipboardList,
  MousePointerClick,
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import PageHeader from '@/components/presales/PageHeader';
import { useCustomProjects } from '@/api/custom';
import type { CustomProjectQuery } from '@/api/custom';
import { getApiErrorMessage } from '@/lib/api-error';
import {
  CUSTOM_PROJECT_STATUSES,
  CUSTOM_PROJECT_STATUS_LABELS,
  isCustomProjectStatus,
} from '@shared/api.interface';
import type {
  CustomProject,
  CustomProjectStatus,
  CustomProjectSummary,
} from '@shared/api.interface';

import ProjectCard from './ProjectCard';
import ProjectDetail from './ProjectDetail';
import ProjectFormDialog from './ProjectFormDialog';

type StatusFilter = CustomProjectStatus | 'all';

const LIST_LIMIT = 50;

const ProjectCardSkeleton = () => (
  <div className="rounded-lg border border-border bg-card p-5">
    <div className="flex items-center gap-2">
      <Skeleton className="h-4 w-14 rounded-full" />
      <Skeleton className="h-3 w-16" />
      <Skeleton className="h-3 w-24" />
    </div>
    <div className="mt-3 space-y-2">
      <Skeleton className="h-4 w-2/3" />
      <Skeleton className="h-3 w-1/3" />
    </div>
    <div className="mt-3 space-y-1.5">
      <Skeleton className="h-3 w-full" />
      <Skeleton className="h-3 w-4/5" />
    </div>
  </div>
);

const ProjectListSkeleton = () => (
  <div className="space-y-3">
    {Array.from({ length: 3 }).map((_: unknown, index: number) => (
      <ProjectCardSkeleton key={`project-skeleton-${index}`} />
    ))}
  </div>
);

const CustomProjectsPage = () => {
  const [status, setStatus] = useState<StatusFilter>('all');
  const [keywordInput, setKeywordInput] = useState<string>('');
  const [keyword, setKeyword] = useState<string>('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState<boolean>(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setKeyword(keywordInput.trim());
    }, 300);
    return () => window.clearTimeout(timer);
  }, [keywordInput]);

  const query = useMemo<CustomProjectQuery>(
    () => ({
      status: status === 'all' ? undefined : status,
      keyword: keyword || undefined,
      limit: LIST_LIMIT,
    }),
    [status, keyword],
  );

  const { data, isLoading, isFetching, isError, error, refetch } =
    useCustomProjects(query);

  const items: CustomProjectSummary[] = data?.items ?? [];
  const hasFilters: boolean = keyword.length > 0 || status !== 'all';

  const handleSearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setKeyword(keywordInput.trim());
  };

  const handleStatusChange = (value: string) => {
    setStatus(isCustomProjectStatus(value) ? value : 'all');
  };

  const handleResetFilters = () => {
    setKeywordInput('');
    setKeyword('');
    setStatus('all');
  };

  const handleCreated = (project: CustomProject) => {
    setSelectedId(project.id);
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
              <EmptyTitle>没有匹配的定制项目</EmptyTitle>
              <EmptyDescription>
                当前关键词与状态下没有项目，换个关键词，或清除筛选查看全部项目。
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
              <ClipboardList className="size-6" />
            </EmptyMedia>
            <EmptyTitle>还没有定制项目</EmptyTitle>
            <EmptyDescription>
              先去选型查询，把确认过的产品与配件加入项目，这里会按客户需求归档。
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <Button asChild variant="outline">
                <Link to="/custom/query">去选型查询</Link>
              </Button>
              <Button onClick={() => setFormOpen(true)}>
                <Plus className="size-4" />
                新建项目
              </Button>
            </div>
          </EmptyContent>
        </Empty>
      </div>
    );
  };

  const renderList = () => {
    if (isLoading) return <ProjectListSkeleton />;

    if (isError) {
      return (
        <Alert variant="destructive">
          <TriangleAlert className="size-4" />
          <AlertTitle>项目加载失败</AlertTitle>
          <AlertDescription>
            <p>{getApiErrorMessage(error, '项目加载失败，请稍后重试')}</p>
            <Button
              variant="outline"
              size="sm"
              className="mt-1"
              disabled={isFetching}
              onClick={() => void refetch()}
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
      <div className="space-y-3">
        {items.map((project: CustomProjectSummary) => (
          <ProjectCard
            key={project.id}
            project={project}
            selected={project.id === selectedId}
            onSelect={setSelectedId}
          />
        ))}
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="定制项目"
        description="把客户需求涉及的产品与配件归入同一个项目，记录定制说明与状态。"
        actions={
          <Button onClick={() => setFormOpen(true)}>
            <Plus className="size-4" />
            新建项目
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
              aria-label="搜索定制项目"
              className="pl-8"
              placeholder="搜索标题、客户或需求"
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

        <div className="flex items-center gap-2">
          <label
            htmlFor="project-status-filter"
            className="text-xs text-muted-foreground"
          >
            状态
          </label>
          <Select
            value={status}
            onValueChange={handleStatusChange}
          >
            <SelectTrigger
              id="project-status-filter"
              className="w-36"
              aria-label="按状态筛选项目"
            >
              <SelectValue placeholder="全部状态" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">全部状态</SelectItem>
              {CUSTOM_PROJECT_STATUSES.map((option) => (
                <SelectItem key={option} value={option}>
                  {CUSTOM_PROJECT_STATUS_LABELS[option]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-5 lg:items-start">
        <div className="lg:col-span-2">{renderList()}</div>

        <div className="lg:col-span-3">
          {selectedId ? (
            <ProjectDetail
              projectId={selectedId}
              onDeleted={() => setSelectedId(null)}
            />
          ) : (
            <div className="rounded-lg border border-dashed border-border bg-card p-8 text-center">
              <MousePointerClick
                className="mx-auto size-6 text-muted-foreground"
                strokeWidth={1.75}
              />
              <p className="mt-3 text-sm font-medium text-foreground">
                选择一个项目看详情
              </p>
              <p className="mx-auto mt-1 max-w-sm text-xs leading-relaxed text-muted-foreground">
                点左侧任意项目，可编辑客户需求、状态与定制说明，并维护项目里的产品与配件条目。
              </p>
            </div>
          )}
        </div>
      </div>

      <ProjectFormDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        onCreated={handleCreated}
      />
    </div>
  );
};

export default CustomProjectsPage;
