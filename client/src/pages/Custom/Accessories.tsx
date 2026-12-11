import { useMemo, useState } from 'react';
import type { FC } from 'react';
import { Link } from 'react-router-dom';
import { FileSearch, RefreshCw, TriangleAlert, Wrench } from 'lucide-react';

import PageHeader from '@/components/presales/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { useCustomAccessories } from '@/api/custom';
import { getApiErrorMessage } from '@/lib/api-error';
import {
  CUSTOM_CATEGORIES,
  CUSTOM_CATEGORY_LABELS,
  CUSTOM_ITEM_TYPES,
  CUSTOM_ITEM_TYPE_LABELS,
  isCustomCategory,
  isCustomItemType,
} from '@shared/api.interface';
import type {
  CustomAccessory,
  CustomAccessoryQuery,
  CustomCategory,
  CustomItemType,
} from '@shared/api.interface';

import AccessoryCard from './AccessoryCard';

type CategoryFilter = CustomCategory | 'all';
type ItemTypeFilter = CustomItemType | 'all';

const ACCESSORY_LIMIT = 50;

const AccessoryCardSkeleton: FC = () => (
  <div className="rounded-lg border border-border bg-card p-5">
    <div className="flex items-center gap-2">
      <Skeleton className="h-4 w-1/3" />
      <Skeleton className="ml-auto h-5 w-16 rounded-full" />
      <Skeleton className="h-5 w-14 rounded-full" />
    </div>
    <div className="mt-3 flex gap-4">
      <Skeleton className="h-3 w-24" />
      <Skeleton className="h-3 w-20" />
    </div>
    <Skeleton className="mt-3 h-3 w-2/3" />
    <Skeleton className="mt-2 h-3 w-1/2" />
    <div className="mt-4 flex items-center gap-2 border-t border-border pt-3">
      <Skeleton className="h-3 w-28" />
      <Skeleton className="ml-auto h-8 w-24" />
    </div>
  </div>
);

const AccessoriesPage: FC = () => {
  const [keyword, setKeyword] = useState<string>('');
  const [category, setCategory] = useState<CategoryFilter>('all');
  const [itemType, setItemType] = useState<ItemTypeFilter>('all');
  const [hostModel, setHostModel] = useState<string>('');

  const query: CustomAccessoryQuery = useMemo(() => {
    const trimmedKeyword: string = keyword.trim();
    const trimmedModel: string = hostModel.trim();
    return {
      q: trimmedKeyword.length > 0 ? trimmedKeyword : undefined,
      category: category === 'all' ? undefined : category,
      itemType: itemType === 'all' ? undefined : itemType,
      hostModel: trimmedModel.length > 0 ? trimmedModel : undefined,
      limit: ACCESSORY_LIMIT,
    };
  }, [keyword, category, itemType, hostModel]);

  const { data, isLoading, isError, error, refetch, isFetching } =
    useCustomAccessories(query);

  const items: CustomAccessory[] = data?.items ?? [];
  const total: number = data?.total ?? 0;
  const filtered: boolean =
    keyword.trim().length > 0 ||
    hostModel.trim().length > 0 ||
    category !== 'all' ||
    itemType !== 'all';

  const handleCategoryChange = (value: string): void => {
    if (value === 'all') {
      setCategory('all');
      return;
    }
    if (isCustomCategory(value)) setCategory(value);
  };

  const handleItemTypeChange = (value: string): void => {
    if (value === 'all') {
      setItemType('all');
      return;
    }
    if (isCustomItemType(value)) setItemType(value);
  };

  const handleClear = (): void => {
    setKeyword('');
    setHostModel('');
    setCategory('all');
    setItemType('all');
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="配件与定制"
        description="按名称、接口、类别或型号查可选配外设，每条都带 SKU、适用型号与官方来源。"
      />

      <section className="space-y-4 rounded-lg border border-border bg-card p-5">
        <div className="scale-rule">
          <h2 className="text-sm font-semibold text-foreground">筛选</h2>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <div className="space-y-1.5">
            <span className="text-xs font-medium text-muted-foreground">
              关键词
            </span>
            <Input
              value={keyword}
              aria-label="配件关键词"
              placeholder="配件名 / SKU / 接口 / 型号"
              className="h-9"
              onChange={(event: React.ChangeEvent<HTMLInputElement>) =>
                setKeyword(event.target.value)
              }
            />
          </div>
          <div className="space-y-1.5">
            <span className="text-xs font-medium text-muted-foreground">
              类别
            </span>
            <Select value={category} onValueChange={handleCategoryChange}>
              <SelectTrigger className="h-9 w-full" aria-label="按类别筛选">
                <SelectValue placeholder="全部类别" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">全部类别</SelectItem>
                {CUSTOM_CATEGORIES.map((value: CustomCategory) => (
                  <SelectItem key={value} value={value}>
                    {CUSTOM_CATEGORY_LABELS[value]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <span className="text-xs font-medium text-muted-foreground">
              类型
            </span>
            <Select value={itemType} onValueChange={handleItemTypeChange}>
              <SelectTrigger className="h-9 w-full" aria-label="按类型筛选">
                <SelectValue placeholder="全部类型" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">全部类型</SelectItem>
                {CUSTOM_ITEM_TYPES.map((value: CustomItemType) => (
                  <SelectItem key={value} value={value}>
                    {CUSTOM_ITEM_TYPE_LABELS[value]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <span className="text-xs font-medium text-muted-foreground">
              适用型号
            </span>
            <Input
              value={hostModel}
              aria-label="适用型号"
              placeholder="如 J4012"
              className="tnum h-9"
              onChange={(event: React.ChangeEvent<HTMLInputElement>) =>
                setHostModel(event.target.value)
              }
            />
          </div>
        </div>
      </section>

      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="scale-rule">
            <h2 className="text-sm font-semibold text-foreground">配件清单</h2>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-xs text-muted-foreground">
              共 <span className="tnum">{total}</span> 条
            </span>
            {filtered ? (
              <Button type="button" variant="ghost" size="sm" onClick={handleClear}>
                清除筛选
              </Button>
            ) : null}
          </div>
        </div>

        {isLoading ? (
          <div className="grid gap-4 lg:grid-cols-2">
            {Array.from({ length: 3 }).map((_, index: number) => (
              <AccessoryCardSkeleton key={index} />
            ))}
          </div>
        ) : isError ? (
          <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed border-destructive/40 bg-destructive/5 p-10 text-center">
            <TriangleAlert className="size-8 text-destructive" strokeWidth={1.75} />
            <p className="text-sm font-medium text-foreground">配件列表加载失败</p>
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
        ) : items.length === 0 ? (
          <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed border-border bg-card p-10 text-center">
            <Wrench className="size-8 text-muted-foreground" strokeWidth={1.75} />
            <p className="text-sm font-medium text-foreground">
              {filtered ? '没有符合条件的配件' : '还没有配件数据'}
            </p>
            <p className="max-w-md text-xs leading-5 text-muted-foreground">
              {filtered
                ? '换个类别、类型或型号试试，也可以清除筛选查看全部配件。'
                : '还没有配件数据，去「待审核配件」抓取并审核，通过的条目会出现在这里。'}
            </p>
            {filtered ? (
              <Button type="button" variant="outline" size="sm" onClick={handleClear}>
                清除筛选
              </Button>
            ) : (
              <Button asChild size="sm">
                <Link to="/custom/review">
                  <FileSearch className="size-3.5" strokeWidth={1.75} />
                  去待审核配件
                </Link>
              </Button>
            )}
          </div>
        ) : (
          <div data-ai-section-type="card-list" className="grid gap-4 lg:grid-cols-2">
            {items.map((accessory: CustomAccessory) => (
              <AccessoryCard key={accessory.id} accessory={accessory} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
};

export default AccessoriesPage;
