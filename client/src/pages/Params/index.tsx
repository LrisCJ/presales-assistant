import { useEffect, useMemo, useState } from 'react';
import { AlertCircle, Search, Table2, X } from 'lucide-react';

import { useMatrix } from '@/api/presales';
import PageHeader from '@/components/presales/PageHeader';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { getApiErrorMessage } from '@/lib/api-error';
import {
  MATRIX_TABLE_KEYS,
  MATRIX_TABLE_LABELS,
  type MatrixTableKey,
} from '@shared/api.interface';
import MatrixTable from './MatrixTable';

const SEARCH_DEBOUNCE_MS = 300;

const MatrixSkeleton = () => (
  <div className="space-y-2 rounded-lg border border-border bg-card p-4">
    <Skeleton className="h-8 w-40" />
    {Array.from({ length: 9 }).map((_, index: number) => (
      <Skeleton key={index} className="h-7 w-full" />
    ))}
  </div>
);

const ParamsPage = () => {
  const [tableKey, setTableKey] = useState<MatrixTableKey>('whole');
  const [keyword, setKeyword] = useState('');
  const [appliedKeyword, setAppliedKeyword] = useState('');

  useEffect(() => {
    const timer = window.setTimeout(
      () => setAppliedKeyword(keyword.trim()),
      SEARCH_DEBOUNCE_MS,
    );
    return () => window.clearTimeout(timer);
  }, [keyword]);

  const query = useMemo(
    () => ({ tableKey, keyword: appliedKeyword }),
    [tableKey, appliedKeyword],
  );
  const matrixQuery = useMatrix(query);
  const data = matrixQuery.data;
  const hasData = Boolean(data && data.models.length > 0);

  return (
    <div className="space-y-6">
      <PageHeader
        title="参数对比"
        description="按整机 / 载板 / 模组对比各型号的网络与接口参数。表中没有标注的参数，表示该型号不具备这项接口或功能。"
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs
          value={tableKey}
          onValueChange={(value: string) =>
            setTableKey(value as MatrixTableKey)
          }
        >
          <TabsList>
            {MATRIX_TABLE_KEYS.map((key: MatrixTableKey) => (
              <TabsTrigger key={key} value={key}>
                {MATRIX_TABLE_LABELS[key]}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
        <div className="relative w-full sm:w-80">
          <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={keyword}
            onChange={(event) => setKeyword(event.target.value)}
            placeholder="搜索型号、SKU 或参数名"
            aria-label="搜索型号、SKU 或参数名"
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
      </div>

      {matrixQuery.isLoading ? <MatrixSkeleton /> : null}

      {matrixQuery.isError ? (
        <Alert variant="destructive">
          <AlertCircle />
          <AlertTitle>参数对比加载失败</AlertTitle>
          <AlertDescription>
            <p className="break-words">
              {getApiErrorMessage(matrixQuery.error, '无法读取参数对比表，请稍后重试')}
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="mt-2"
              onClick={() => void matrixQuery.refetch()}
            >
              重新加载
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}

      {!matrixQuery.isLoading && !matrixQuery.isError && !hasData ? (
        <div className="rounded-lg border border-border bg-card">
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <Table2 className="size-6" />
              </EmptyMedia>
              <EmptyTitle>
                {appliedKeyword.length > 0 ? '没有匹配的型号或参数' : '这张对比表还没有数据'}
              </EmptyTitle>
              <EmptyDescription>
                {appliedKeyword.length > 0
                  ? '换个型号、SKU 或参数关键词试试，例如 J4012、110110145、WiFi。'
                  : '导入产品参数对比表后，这里会按型号列出网络与接口参数。'}
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        </div>
      ) : null}

      {!matrixQuery.isLoading && !matrixQuery.isError && hasData && data ? (
        <>
          <p className="tnum text-xs text-muted-foreground" data-testid="matrix-summary">
            {MATRIX_TABLE_LABELS[data.tableKey]}表：{data.models.length} 个型号 ·{' '}
            {data.paramKeys.length} 项参数；“—” 表示表中没有这项配置，即该型号不具备。
          </p>
          <MatrixTable data={data} keyword={appliedKeyword} />
        </>
      ) : null}
    </div>
  );
};

export default ParamsPage;
