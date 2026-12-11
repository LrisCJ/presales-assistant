import { useState } from 'react';
import type { FC } from 'react';
import { Link } from 'react-router-dom';
import dayjs from 'dayjs';
import {
  ExternalLink,
  RotateCcw,
  Star,
  StarOff,
  TriangleAlert,
} from 'lucide-react';
import { toast } from 'sonner';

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
import PageHeader from '@/components/presales/PageHeader';
import { useCustomFavorites, useToggleFavorite } from '@/api/custom';
import { getApiErrorMessage } from '@/lib/api-error';
import type { CustomFavoriteItem } from '@shared/api.interface';
import { UniversalLink } from '@lark-apaas/client-toolkit/components/UniversalLink';

const formatDateTime = (value: string): string => {
  const parsed = dayjs(value);
  return parsed.isValid() ? parsed.format('YYYY-MM-DD HH:mm') : '—';
};

const FavoriteCardSkeleton = () => (
  <div className="rounded-lg border border-border bg-card p-5">
    <div className="space-y-2">
      <Skeleton className="h-4 w-2/3" />
      <Skeleton className="h-3 w-24" />
      <Skeleton className="h-3 w-32" />
    </div>
    <div className="mt-4 flex items-center justify-between gap-2">
      <Skeleton className="h-6 w-24" />
      <Skeleton className="h-6 w-20" />
    </div>
  </div>
);

const FavoriteListSkeleton = () => (
  <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
    {Array.from({ length: 3 }).map((_: unknown, index: number) => (
      <FavoriteCardSkeleton key={`favorite-skeleton-${index}`} />
    ))}
  </div>
);

const FavoriteCard: FC<{ item: CustomFavoriteItem }> = ({ item }) => {
  const [pending, setPending] = useState<boolean>(false);
  const toggleFavorite = useToggleFavorite();

  const handleRemove = async () => {
    setPending(true);
    try {
      await toggleFavorite.mutateAsync({
        sku: item.sku,
        productName: item.productName,
        productUrl: item.productUrl ?? undefined,
      });
      toast.success(`已取消收藏「${item.productName}」`);
    } catch (error: unknown) {
      toast.error(getApiErrorMessage(error, '取消收藏失败，请稍后重试'));
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="rise flex flex-col justify-between gap-4 rounded-lg border border-border bg-card p-5 transition-colors duration-200 hover:border-primary">
      <div className="min-w-0 space-y-1.5">
        <h3 className="text-[15px] font-medium break-words text-foreground">
          {item.productName}
        </h3>
        <p className="tnum text-[11px] text-muted-foreground">
          SKU {item.sku}
        </p>
        <p className="tnum text-[11px] text-muted-foreground">
          收藏于 {formatDateTime(item.createdAt)}
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        {item.productUrl ? (
          <Button asChild variant="outline" size="sm">
            <UniversalLink
              to={item.productUrl}
              target="_blank"
              rel="noreferrer"
              aria-label={`打开 ${item.productName} 的商品页`}
            >
              <ExternalLink className="size-3.5" />
              打开商品页
            </UniversalLink>
          </Button>
        ) : (
          <span className="text-[11px] text-muted-foreground">暂无商品链接</span>
        )}
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="text-muted-foreground hover:text-destructive"
          aria-label={`取消收藏 ${item.productName}`}
          disabled={pending}
          onClick={() => void handleRemove()}
        >
          <StarOff className="size-3.5" />
          {pending ? '取消中…' : '取消收藏'}
        </Button>
      </div>
    </div>
  );
};

const CustomFavoritesPage = () => {
  const { data, isLoading, isFetching, isError, error, refetch } =
    useCustomFavorites();

  const items: CustomFavoriteItem[] = data ?? [];

  const renderBody = () => {
    if (isLoading) return <FavoriteListSkeleton />;

    if (isError) {
      return (
        <Alert variant="destructive">
          <TriangleAlert className="size-4" />
          <AlertTitle>收藏加载失败</AlertTitle>
          <AlertDescription>
            <p>
              {getApiErrorMessage(error, '收藏加载失败，请稍后重试')}
            </p>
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

    if (items.length === 0) {
      return (
        <div className="rounded-lg border border-border bg-card">
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <Star className="size-6" />
              </EmptyMedia>
              <EmptyTitle>还没有收藏的产品</EmptyTitle>
              <EmptyDescription>
                去选型查询搜到产品后点星标即可收藏，报价或出方案前在这里快速回看。
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Button asChild variant="outline">
                <Link to="/custom/query">去选型查询</Link>
              </Button>
            </EmptyContent>
          </Empty>
        </div>
      );
    }

    return (
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {items.map((item: CustomFavoriteItem) => (
          <FavoriteCard key={item.sku} item={item} />
        ))}
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="我的收藏"
        description="收起来的候选产品，报价或出方案前快速回看。"
        actions={
          isLoading || isError ? null : (
            <span className="tnum text-xs text-muted-foreground">
              共 {items.length} 个收藏
            </span>
          )
        }
      />

      {renderBody()}
    </div>
  );
};

export default CustomFavoritesPage;
