import { useRef, useState } from 'react';
import type { FC } from 'react';
import { Link } from 'react-router-dom';
import {
  ClipboardCheck,
  Loader2,
  RefreshCw,
  TriangleAlert,
  Wrench,
} from 'lucide-react';
import { toast } from 'sonner';

import PageHeader from '@/components/presales/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  useApproveCandidate,
  useCustomCandidates,
  useCustomScan,
} from '@/api/custom';
import { getApiErrorMessage } from '@/lib/api-error';
import {
  CUSTOM_CANDIDATE_STATUSES,
  CUSTOM_CANDIDATE_STATUS_LABELS,
} from '@shared/api.interface';
import type {
  CustomAccessoryCandidate,
  CustomAccessoryDraft,
  CustomCandidateStatus,
  CustomScanResponse,
} from '@shared/api.interface';

import ReviewCandidateCard from './ReviewCandidateCard';
import ReviewRejectDialog from './ReviewRejectDialog';

const STATUS_TABS: CustomCandidateStatus[] = [...CUSTOM_CANDIDATE_STATUSES];

const EMPTY_TEXTS: Record<
  CustomCandidateStatus,
  { title: string; hint: string }
> = {
  pending: {
    title: '还没有待审核候选，抓取一次试试',
    hint: '在上方填入型号、SKU 或页面链接后点「抓取候选」，工具会读取 wiki 与手册里的可选配说明生成候选。',
  },
  approved: {
    title: '还没有已入库记录',
    hint: '审核通过并入库的候选会留在这里，对应条目同时出现在配件目录。',
  },
  rejected: {
    title: '还没有已驳回记录',
    hint: '被驳回的候选会留在这里，并保留填写过的驳回原因。',
  },
};

const CandidateCardSkeleton: FC = () => (
  <div className="rounded-lg border border-border bg-card p-5">
    <div className="flex items-center gap-2">
      <Skeleton className="h-5 w-14 rounded-full" />
      <Skeleton className="h-5 w-16 rounded-full" />
      <Skeleton className="ml-auto h-3 w-28" />
    </div>
    <Skeleton className="mt-3 h-4 w-1/2" />
    <Skeleton className="mt-2 h-3 w-2/3" />
    <div className="mt-3 flex gap-4">
      <Skeleton className="h-3 w-20" />
      <Skeleton className="h-3 w-20" />
      <Skeleton className="h-3 w-16" />
    </div>
    <div className="mt-4 flex items-center gap-2 border-t border-border pt-3">
      <Skeleton className="h-8 w-24" />
      <Skeleton className="h-8 w-16" />
    </div>
  </div>
);

const ReviewPage: FC = () => {
  const [status, setStatus] = useState<CustomCandidateStatus>('pending');
  const [hostModel, setHostModel] = useState<string>('');
  const [hostSku, setHostSku] = useState<string>('');
  const [pageUrl, setPageUrl] = useState<string>('');
  const [scanError, setScanError] = useState<string | null>(null);
  const [failures, setFailures] = useState<string[]>([]);
  const [rejectTarget, setRejectTarget] =
    useState<CustomAccessoryCandidate | null>(null);

  const hostModelRef = useRef<HTMLInputElement>(null);

  const scan = useCustomScan();
  const approve = useApproveCandidate();

  const { data, isLoading, isError, error, refetch, isFetching } =
    useCustomCandidates(status);

  const candidates: CustomAccessoryCandidate[] = data ?? [];
  const approvingId: string | null = approve.isPending
    ? (typeof approve.variables === 'string'
        ? approve.variables
        : (approve.variables?.id ?? null))
    : null;

  const handleStatusChange = (value: string): void => {
    if (!CUSTOM_CANDIDATE_STATUSES.includes(value as CustomCandidateStatus)) {
      return;
    }
    setStatus(value as CustomCandidateStatus);
  };

  const handleScan = (): void => {
    const model: string = hostModel.trim();
    const sku: string = hostSku.trim();
    const url: string = pageUrl.trim();

    if (model.length === 0 && sku.length === 0 && url.length === 0) {
      setScanError('至少填型号、SKU 或链接之一');
      return;
    }

    setScanError(null);
    setFailures([]);

    scan.mutate(
      {
        hostModel: model.length > 0 ? model : undefined,
        hostSku: sku.length > 0 ? sku : undefined,
        url: url.length > 0 ? url : undefined,
      },
      {
        onSuccess: (result: CustomScanResponse) => {
          setFailures(result.failures ?? []);
          toast.success(
            `抓取完成：新增 ${result.created} / 更新 ${result.updated}`,
          );
          setStatus('pending');
        },
        onError: (mutationError: unknown) => {
          setScanError(
            getApiErrorMessage(mutationError, '抓取失败，请稍后重试'),
          );
        },
      },
    );
  };

  const handleApprove = (
    candidate: CustomAccessoryCandidate,
    items: CustomAccessoryDraft[],
  ): void => {
    approve.mutate(
      { id: candidate.id, items },
      {
        onSuccess: (result) => {
          toast.success(`已入库 ${result.imported} 条`);
        },
        onError: (mutationError: unknown) => {
          toast.error(getApiErrorMessage(mutationError, '入库失败，请稍后重试'));
        },
      },
    );
  };

  const emptyText = EMPTY_TEXTS[status];

  return (
    <div className="space-y-6">
      <PageHeader
        title="待审核配件"
        description="从 wiki 与用户手册抽取出的可选配项，确认适用型号与 SKU 后才进入配件目录。"
      />

      <section className="space-y-4 rounded-lg border border-border bg-card p-5">
        <div className="scale-rule">
          <h2 className="text-sm font-semibold text-foreground">抓取候选</h2>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-1.5">
            <span className="text-xs font-medium text-muted-foreground">
              型号
            </span>
            <Input
              ref={hostModelRef}
              value={hostModel}
              aria-label="主机型号"
              placeholder="如 J4012"
              className="tnum h-9"
              onChange={(event: React.ChangeEvent<HTMLInputElement>) =>
                setHostModel(event.target.value)
              }
            />
          </div>
          <div className="space-y-1.5">
            <span className="text-xs font-medium text-muted-foreground">
              SKU
            </span>
            <Input
              value={hostSku}
              aria-label="主机 SKU"
              placeholder="如 110110145"
              className="tnum h-9"
              onChange={(event: React.ChangeEvent<HTMLInputElement>) =>
                setHostSku(event.target.value)
              }
            />
          </div>
          <div className="space-y-1.5">
            <span className="text-xs font-medium text-muted-foreground">
              页面链接
            </span>
            <Input
              value={pageUrl}
              aria-label="页面链接"
              placeholder="wiki 或手册链接"
              className="h-9"
              onChange={(event: React.ChangeEvent<HTMLInputElement>) =>
                setPageUrl(event.target.value)
              }
            />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button
            type="button"
            disabled={scan.isPending}
            onClick={handleScan}
          >
            {scan.isPending ? (
              <Loader2 className="size-3.5 animate-spin" strokeWidth={1.75} />
            ) : (
              <Wrench className="size-3.5" strokeWidth={1.75} />
            )}
            {scan.isPending ? '抓取中…' : '抓取候选'}
          </Button>
          <span className="text-xs text-muted-foreground">
            至少填型号、SKU 或链接之一
          </span>
        </div>
        {scanError ? (
          <p className="text-xs leading-5 break-words text-destructive">
            {scanError}
          </p>
        ) : null}
        {failures.length > 0 ? (
          <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-4">
            <p className="flex items-center gap-1.5 text-xs font-medium text-foreground">
              <TriangleAlert className="size-3.5 text-destructive" strokeWidth={1.75} />
              以下来源抓取失败
            </p>
            <ul className="mt-2 space-y-1 text-xs leading-5 break-words text-muted-foreground">
              {failures.map((failure: string, index: number) => (
                <li key={`${failure}-${index}`}>{failure}</li>
              ))}
            </ul>
          </div>
        ) : null}
      </section>

      <section className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="scale-rule">
              <h2 className="text-sm font-semibold text-foreground">候选清单</h2>
            </div>
            <span className="text-xs text-muted-foreground">
              共 <span className="tnum">{candidates.length}</span> 条
            </span>
          </div>
          <Tabs value={status} onValueChange={handleStatusChange}>
            <TabsList>
              {STATUS_TABS.map((value: CustomCandidateStatus) => (
                <TabsTrigger key={value} value={value}>
                  {CUSTOM_CANDIDATE_STATUS_LABELS[value]}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
        </div>

        {isLoading ? (
          <div className="grid gap-4 lg:grid-cols-2">
            {Array.from({ length: 3 }).map((_, index: number) => (
              <CandidateCardSkeleton key={index} />
            ))}
          </div>
        ) : isError ? (
          <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed border-destructive/40 bg-destructive/5 p-10 text-center">
            <TriangleAlert className="size-8 text-destructive" strokeWidth={1.75} />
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
              <RefreshCw
                className={isFetching ? 'animate-spin' : undefined}
                strokeWidth={1.75}
              />
              重试
            </Button>
          </div>
        ) : candidates.length === 0 ? (
          <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed border-border bg-card p-10 text-center">
            <ClipboardCheck
              className="size-8 text-muted-foreground"
              strokeWidth={1.75}
            />
            <p className="text-sm font-medium text-foreground">
              {emptyText.title}
            </p>
            <p className="max-w-md text-xs leading-5 text-muted-foreground">
              {emptyText.hint}
            </p>
            {status === 'pending' ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => hostModelRef.current?.focus()}
              >
                填一个型号去抓取
              </Button>
            ) : (
              <Button asChild variant="outline" size="sm">
                <Link to="/custom/accessories">查看配件目录</Link>
              </Button>
            )}
          </div>
        ) : (
          <div data-ai-section-type="card-list" className="grid gap-4 lg:grid-cols-2">
            {candidates.map((candidate: CustomAccessoryCandidate) => (
              <ReviewCandidateCard
                key={candidate.id}
                candidate={candidate}
                approving={approvingId === candidate.id}
                onApprove={handleApprove}
                onReject={setRejectTarget}
              />
            ))}
          </div>
        )}
      </section>

      <ReviewRejectDialog
        candidate={rejectTarget}
        open={rejectTarget !== null}
        onOpenChange={(open: boolean) => {
          if (!open) setRejectTarget(null);
        }}
      />
    </div>
  );
};

export default ReviewPage;
