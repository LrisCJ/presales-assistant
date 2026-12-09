import { useState } from 'react';
import dayjs from 'dayjs';
import {
  ClipboardCheck,
  Layers,
  RefreshCw,
  Table2,
  TriangleAlert,
} from 'lucide-react';
import { toast } from 'sonner';

import PageHeader from '@/components/presales/PageHeader';
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useCatalogAudit, useCatalogScan } from '@/api/catalog';
import { getApiErrorMessage } from '@/lib/api-error';
import type {
  CatalogAuditResponse,
  CatalogCandidate,
  CatalogScanResult,
  CatalogSummary,
} from '@shared/api.interface';

import AuditDiffList from './AuditDiffList';
import CandidateApproveDialog from './CandidateApproveDialog';
import CandidateList from './CandidateList';

interface StatBlockProps {
  label: string;
  value: number;
  hint: string;
  loading: boolean;
  icon: typeof Layers;
}

const StatBlock = ({
  label,
  value,
  hint,
  loading,
  icon: Icon,
}: StatBlockProps) => (
  <div className="flex flex-col gap-2 rounded-lg border border-border bg-card p-5">
    <span className="flex items-center gap-2 text-xs text-muted-foreground">
      <Icon className="size-4 shrink-0 text-primary" />
      <span className="truncate">{label}</span>
    </span>
    {loading ? (
      <Skeleton className="h-7 w-16" />
    ) : (
      <p className="tnum text-xl text-foreground">{value}</p>
    )}
    <p className="text-xs leading-relaxed text-muted-foreground">{hint}</p>
  </div>
);

const CandidateSkeleton = () => (
  <div className="space-y-3">
    {Array.from({ length: 3 }).map((_: unknown, index: number) => (
      <div
        key={`candidate-skeleton-${index}`}
        className="rounded-lg border border-border bg-card p-5"
      >
        <Skeleton className="h-4 w-1/3" />
        <Skeleton className="mt-3 h-3 w-2/3" />
      </div>
    ))}
  </div>
);

const CatalogAuditPage = () => {
  const { data, isLoading, isError, error, refetch } = useCatalogAudit();
  const scan = useCatalogScan();
  const [approving, setApproving] = useState<CatalogCandidate | null>(null);

  const summary: CatalogSummary | undefined = data?.summary;
  const candidates: CatalogCandidate[] = data?.candidates ?? [];
  const lastScannedText: string = summary?.lastScannedAt
    ? dayjs(summary.lastScannedAt).format('YYYY-MM-DD HH:mm')
    : '尚未扫描';

  const handleScan = (): void => {
    scan.mutate(undefined, {
      onSuccess: (result: CatalogScanResult) => {
        toast.success(
          `扫描 ${result.scannedDocs} 份资料、${result.scannedFaqs} 条 FAQ，新增 ${result.newCandidates} 个候选型号`,
        );
      },
      onError: (scanError: unknown) => {
        toast.error(getApiErrorMessage(scanError, '扫描失败，请稍后重试'));
      },
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="对账与补充"
        description="SKU 目录、型号关系与参数对比表互相对账：表里有而目录缺的型号可以确认入库，资料与 FAQ 里出现的新型号会生成候选等你确认；差异统一在这里处理。"
      />

      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={handleScan} disabled={scan.isPending}>
          <RefreshCw className={scan.isPending ? 'animate-spin' : ''} />
          {scan.isPending ? '正在扫描' : '扫描资料与 FAQ 识别新型号'}
        </Button>
        <p className="text-xs text-muted-foreground">
          上次扫描：{lastScannedText}
        </p>
      </div>

      {isError ? (
        <Alert variant="destructive">
          <TriangleAlert className="size-4" />
          <AlertTitle>对账数据加载失败</AlertTitle>
          <AlertDescription>
            {getApiErrorMessage(error, '刷新页面重试，或稍后再查看。')}
            <Button
              variant="ghost"
              size="sm"
              className="ml-2 h-auto p-0 text-xs text-primary hover:bg-transparent hover:underline"
              onClick={() => void refetch()}
            >
              重新加载
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}

      <div className="grid gap-4 md:grid-cols-4">
        <StatBlock
          label="SKU 产品目录"
          value={summary?.skuCount ?? 0}
          loading={isLoading}
          icon={Layers}
          hint={`其中 ${summary?.skuOnly ?? 0} 个型号在参数对比表还没有对应列`}
        />
        <StatBlock
          label="参数对比表"
          value={summary?.matrixModelCount ?? 0}
          loading={isLoading}
          icon={Table2}
          hint={`表内有 ${summary?.matrixOnly ?? 0} 个 SKU 尚未收进 SKU 目录`}
        />
        <StatBlock
          label="待确认型号"
          value={summary?.candidatePending ?? 0}
          loading={isLoading}
          icon={ClipboardCheck}
          hint="从资料库、FAQ 与参数对比表识别出、还没入库的型号"
        />
        <StatBlock
          label="型号关系待审"
          value={summary?.relationPending ?? 0}
          loading={isLoading}
          icon={TriangleAlert}
          hint="导入的继承 / 同系列关系，在型号关系页确认"
        />
      </div>

      <section className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="scale-rule text-sm font-semibold text-foreground">
            待确认的新型号
          </h2>
          {candidates.length > 0 ? (
            <span className="tnum text-xs text-muted-foreground">
              {candidates.length} 条
            </span>
          ) : null}
        </div>

        {isLoading ? (
          <CandidateSkeleton />
        ) : candidates.length === 0 ? (
          <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed border-border bg-card/60 p-10 text-center">
            <ClipboardCheck className="size-8 text-muted-foreground" />
            <p className="text-sm font-medium text-foreground">
              没有待确认的新型号
            </p>
            <p className="max-w-md text-xs leading-relaxed text-muted-foreground">
              点上方「扫描资料与 FAQ 识别新型号」，资料库型号字段、FAQ
              回答和参数对比表里出现、但 SKU 目录还没收录的型号会列到这里，确认后才入库。
            </p>
          </div>
        ) : (
          <CandidateList candidates={candidates} onApprove={setApproving} />
        )}
      </section>

      <AuditDiffList diffs={data?.diffs ?? []} />

      <CandidateApproveDialog
        candidate={approving}
        onClose={() => setApproving(null)}
      />
    </div>
  );
};

export default CatalogAuditPage;
