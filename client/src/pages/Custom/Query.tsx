import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Info,
  PackagePlus,
  PackageSearch,
  RefreshCw,
  Search,
  SearchX,
  TriangleAlert,
} from 'lucide-react';
import { toast } from 'sonner';

import PageHeader from '@/components/presales/PageHeader';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { useCustomSearch, useToggleFavorite } from '@/api/custom';
import { getApiErrorMessage } from '@/lib/api-error';
import { cn } from '@/lib/utils';
import {
  useQueryHistory,
  type QueryHistoryControls,
} from '@/hooks/use-query-history';
import type {
  CustomAccessory,
  CustomProduct,
  CustomSearchResponse,
  ToggleCustomFavoriteResponse,
} from '@shared/api.interface';

import QueryAccessoryItem from './QueryAccessoryItem';
import QueryAddToProjectDialog from './QueryAddToProjectDialog';
import QueryProductCard from './QueryProductCard';

const MATCH_TYPE_TEXT: Record<CustomSearchResponse['matchType'], string> = {
  sku: '按 SKU 精确命中，规格与箱内清单都取自这个型号的商详页。',
  model: '按型号匹配，同型号的整机与载板会一起列出。',
  keyword: '按关键词匹配产品名、型号与配件，结果可能需要再缩小范围。',
  requirement:
    '按客户需求关键词检索，下面给出候选产品与可能相关的配件，适用性需要逐条确认。',
};

interface AddingTarget {
  products: CustomProduct[];
  /** 从「已选 N 个产品」操作栏打开，关闭时一并清空勾选 */
  fromSelection: boolean;
}

const QueryResultSkeleton = () => (
  <div className="space-y-4">
    {Array.from({ length: 2 }).map((_: unknown, cardIndex: number) => (
      <div
        key={`query-skeleton-${cardIndex}`}
        className="rounded-lg border border-border bg-card p-5"
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex-1 space-y-2">
            <Skeleton className="h-5 w-2/3" />
            <Skeleton className="h-3 w-1/3" />
          </div>
          <Skeleton className="size-9 rounded-md" />
        </div>
        <div className="mt-4 flex gap-2">
          <Skeleton className="h-8 w-16" />
          <Skeleton className="h-8 w-24" />
          <Skeleton className="h-8 w-28" />
        </div>
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {Array.from({ length: 6 }).map(
            (_: unknown, rowIndex: number) => (
              <Skeleton
                key={`query-skeleton-field-${cardIndex}-${rowIndex}`}
                className="h-10 w-full"
              />
            ),
          )}
        </div>
      </div>
    ))}
  </div>
);

const QueryGuide = () => (
  <section className="rise rounded-lg border border-dashed border-border bg-card p-8 text-center">
    <PackageSearch
      className="mx-auto size-6 text-muted-foreground"
      strokeWidth={1.75}
    />
    <p className="mt-3 text-sm font-medium text-foreground">
      还没有开始查询
    </p>
    <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-muted-foreground">
      输入 SKU（如 110110145）、型号（如 J4012）或客户需求（如「需要带 RS485
      的工业网关」）即可核对规格、箱内清单与可选配外设。
    </p>
  </section>
);

const CustomQueryPage = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialKeyword: string = (searchParams.get('q') ?? '').trim();
  const [input, setInput] = useState<string>(initialKeyword);
  const [keyword, setKeyword] = useState<string>(initialKeyword);
  const queryHistory: QueryHistoryControls = useQueryHistory(initialKeyword);
  const [selectedMap, setSelectedMap] = useState<Record<string, CustomProduct>>(
    {},
  );
  const [favoriteOverrides, setFavoriteOverrides] = useState<
    Record<string, boolean>
  >({});
  const [addingTarget, setAddingTarget] = useState<AddingTarget | null>(null);

  const search = useCustomSearch(keyword);
  const toggleFavorite = useToggleFavorite();

  const trimmedInput: string = input.trim();
  const data: CustomSearchResponse | undefined = search.data;
  const products: CustomProduct[] = data?.products ?? [];
  const relatedAccessories: CustomAccessory[] = data?.accessories ?? [];
  const hasSearched: boolean = keyword.length > 0;
  const selectedProducts: CustomProduct[] = Object.values(selectedMap);

  const applySearch = (term: string, recordHistory: boolean): void => {
    const nextKeyword: string = term.trim();
    if (!nextKeyword) return;
    setInput(nextKeyword);
    if (recordHistory) queryHistory.push(nextKeyword);
    setSearchParams({ q: nextKeyword });
    if (nextKeyword === keyword) {
      void search.refetch();
      return;
    }
    setKeyword(nextKeyword);
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    if (!trimmedInput) return;
    applySearch(trimmedInput, true);
  };

  const handleHistoryPrev = (): void => {
    const previousKeyword: string | null = queryHistory.prev();
    if (!previousKeyword) return;
    applySearch(previousKeyword, false);
  };

  const handleHistoryNext = (): void => {
    const followingKeyword: string | null = queryHistory.next();
    if (!followingKeyword) return;
    applySearch(followingKeyword, false);
  };

  const handleToggleSelect = (product: CustomProduct, next: boolean): void => {
    setSelectedMap((previous: Record<string, CustomProduct>) => {
      const nextSelection: Record<string, CustomProduct> = { ...previous };
      if (next) nextSelection[product.sku] = product;
      else delete nextSelection[product.sku];
      return nextSelection;
    });
  };

  const handleClearSelection = (): void => {
    setSelectedMap({});
  };

  const handleCloseAdding = (): void => {
    if (addingTarget?.fromSelection) {
      setSelectedMap({});
    }
    setAddingTarget(null);
  };

  const handleToggleFavorite = (
    product: CustomProduct,
    next: boolean,
  ): void => {
    setFavoriteOverrides((previous: Record<string, boolean>) => ({
      ...previous,
      [product.sku]: next,
    }));
    toggleFavorite.mutate(
      {
        sku: product.sku,
        productName: product.productName,
        productUrl: product.productUrl ?? undefined,
      },
      {
        onSuccess: (result: ToggleCustomFavoriteResponse) => {
          setFavoriteOverrides((previous: Record<string, boolean>) => ({
            ...previous,
            [product.sku]: result.favorite,
          }));
          toast.success(
            result.favorite
              ? `已收藏 ${product.productName}`
              : `已取消收藏 ${product.productName}`,
          );
        },
        onError: (favoriteError: unknown) => {
          setFavoriteOverrides((previous: Record<string, boolean>) => ({
            ...previous,
            [product.sku]: product.favorite,
          }));
          toast.error(
            getApiErrorMessage(favoriteError, '收藏操作失败，请稍后重试'),
          );
        },
      },
    );
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="选型查询"
        description="输入 SKU、型号或客户需求，核对规格、箱内清单与可选配外设，再把确认过的产品加入定制项目。"
      />

      <form
        onSubmit={handleSubmit}
        className="rise rounded-lg border border-border bg-card p-5"
      >
        <div className="flex flex-col gap-3 sm:flex-row">
          <Input
            value={input}
            onChange={(event) => setInput(event.target.value)}
            placeholder="输入 SKU（110110145）、型号（J4012）或客户需求，如「需要带 RS485 的工业网关」"
            aria-label="输入 SKU、型号或客户需求"
            className="h-10"
          />
          <Button
            type="submit"
            className="h-10 shrink-0"
            disabled={!trimmedInput}
          >
            <Search strokeWidth={1.75} />
            搜索
          </Button>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-label="上一个查询"
            onClick={handleHistoryPrev}
            disabled={!queryHistory.canGoPrev}
          >
            <ArrowLeft strokeWidth={1.75} />
            上一页
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-label="下一个查询"
            onClick={handleHistoryNext}
            disabled={!queryHistory.canGoNext}
          >
            下一页
            <ArrowRight strokeWidth={1.75} />
          </Button>
          <p className="text-xs text-muted-foreground">
            最近 <span className="tnum">{queryHistory.history.length}</span>{' '}
            个查询（当前浏览器会话保留 5 个）
          </p>
        </div>
        <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
          SKU 走精确查询，型号列出同型号产品，需求描述按关键词找候选；空关键词不会发起查询。提交搜索后关键词会写进地址栏，可直接分享或刷新恢复。
        </p>
      </form>

      {!hasSearched ? (
        <QueryGuide />
      ) : search.isLoading ? (
        <QueryResultSkeleton />
      ) : search.isError ? (
        <section className="rounded-lg border border-border bg-card p-5">
          <div className="flex items-start gap-3">
            <TriangleAlert
              className="mt-0.5 size-4 shrink-0 text-destructive"
              strokeWidth={1.75}
            />
            <div className="min-w-0 space-y-1">
              <p className="text-sm font-medium text-foreground">查询失败</p>
              <p className="break-words text-xs leading-relaxed text-muted-foreground">
                {getApiErrorMessage(
                  search.error,
                  '查询失败，请稍后重试',
                )}
              </p>
            </div>
          </div>
          <Button
            variant="outline"
            size="sm"
            className="mt-4"
            onClick={() => {
              void search.refetch();
            }}
            disabled={search.isFetching}
          >
            <RefreshCw
              className={search.isFetching ? 'animate-spin' : ''}
              strokeWidth={1.75}
            />
            重试
          </Button>
        </section>
      ) : data ? (
        <section className="space-y-4">
          {selectedProducts.length > 0 ? (
            <div className="rise flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card p-5">
              <p className="text-sm text-foreground">
                已选 <span className="tnum">{selectedProducts.length}</span>{' '}
                个产品，勾选会跨查询保留
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  onClick={() =>
                    setAddingTarget({
                      products: selectedProducts,
                      fromSelection: true,
                    })
                  }
                >
                  <PackagePlus strokeWidth={1.75} />
                  加入定制项目
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleClearSelection}
                >
                  清除
                </Button>
              </div>
            </div>
          ) : null}
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="scale-rule text-sm font-semibold text-foreground">
              查询结果
            </h2>
            <p className="text-xs text-muted-foreground">
              关键词「<span className="text-foreground">{data.keyword}</span>」 ·{' '}
              <span className="tnum text-foreground">{products.length}</span>{' '}
              个产品
              {relatedAccessories.length > 0 ? (
                <>
                  {' '}
                  ·{' '}
                  <span className="tnum text-foreground">
                    {relatedAccessories.length}
                  </span>{' '}
                  个相关配件
                </>
              ) : null}
            </p>
          </div>

          <p className="flex items-start gap-2 text-xs leading-relaxed text-muted-foreground">
            <Info className="mt-0.5 size-3.5 shrink-0 text-primary" strokeWidth={1.75} />
            {MATCH_TYPE_TEXT[data.matchType]}
            {' '}
            结果按 Super、Mini、Robotics、Industrial、Rugged、Classic
            六个系列优先排列，其余型号排在后面。
          </p>

          {data.matchType === 'requirement' ? (
            <section className="space-y-3 rounded-lg border border-border bg-card p-5">
              <div className="space-y-1">
                <h3 className="scale-rule text-sm font-semibold text-foreground">
                  可能相关的配件
                </h3>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  按需求关键词匹配到的候选配件，接口与适用条件还需对着主机型号逐条确认。
                </p>
              </div>
              {relatedAccessories.length > 0 ? (
                <ul className="space-y-3">
                  {relatedAccessories.map((accessory: CustomAccessory) => (
                    <QueryAccessoryItem
                      key={accessory.id}
                      accessory={accessory}
                      showHost
                    />
                  ))}
                </ul>
              ) : (
                <p className="rounded-md border border-dashed border-border p-4 text-xs leading-relaxed text-muted-foreground">
                  这条需求没有匹配到配件。换个说法（如「RS485
                  扩展」「4G 模块」）再查，或直接用型号查询该机型的可选配。
                </p>
              )}
            </section>
          ) : null}

          {products.length > 0 ? (
            <div className="space-y-4" data-ai-section-type="card-list">
              {products.map((product: CustomProduct) => (
                <div
                  key={product.sku}
                  className={cn(
                    'flex items-start gap-3 rounded-lg',
                    selectedMap[product.sku] !== undefined &&
                      'ring-1 ring-primary/40',
                  )}
                >
                  <div className="mt-5 shrink-0">
                    <Checkbox
                      checked={selectedMap[product.sku] !== undefined}
                      onCheckedChange={(checked: boolean | 'indeterminate') => {
                        handleToggleSelect(product, checked === true);
                      }}
                      aria-label={`选择 ${product.productName}`}
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <QueryProductCard
                      product={product}
                      favorite={
                        favoriteOverrides[product.sku] ?? product.favorite
                      }
                      favoritePending={
                        toggleFavorite.isPending &&
                        toggleFavorite.variables?.sku === product.sku
                      }
                      onToggleFavorite={handleToggleFavorite}
                      onAddToProject={(target: CustomProduct) => {
                        setAddingTarget({
                          products: [target],
                          fromSelection: false,
                        });
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <section className="rounded-lg border border-dashed border-border bg-card p-8 text-center">
              <SearchX
                className="mx-auto size-6 text-muted-foreground"
                strokeWidth={1.75}
              />
              <p className="mt-3 text-sm font-medium text-foreground">
                没有匹配到产品
              </p>
              <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-muted-foreground">
                换 SKU 或型号再试，或者把需求描述写得更短；配件也可以在「配件与定制」里单独查。
              </p>
              <Button variant="outline" size="sm" className="mt-3" asChild>
                <Link to="/custom/accessories">去配件与定制</Link>
              </Button>
            </section>
          )}
        </section>
      ) : null}

      {addingTarget ? (
        <QueryAddToProjectDialog
          products={addingTarget.products}
          onClose={handleCloseAdding}
        />
      ) : null}
    </div>
  );
};

export default CustomQueryPage;
