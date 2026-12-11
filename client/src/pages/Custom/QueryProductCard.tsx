import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ExternalLink, PackagePlus, Sparkles, Star } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@/components/ui/tabs';
import { cn } from '@/lib/utils';
import {
  PRODUCT_CATEGORY_LABELS,
  isProductCategory,
  type CustomAccessory,
  type CustomProduct,
  type CustomSpecRow,
} from '@shared/api.interface';

import QueryAccessoryItem from './QueryAccessoryItem';
import { UniversalLink } from '@lark-apaas/client-toolkit/components/UniversalLink';

interface QueryProductCardProps {
  product: CustomProduct;
  favorite: boolean;
  favoritePending: boolean;
  onToggleFavorite: (product: CustomProduct, next: boolean) => void;
  onAddToProject: (product: CustomProduct) => void;
}

const formatPrice = (price: { amount: number; currency: string }): string => {
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: price.currency,
    }).format(price.amount);
  } catch {
    return `${price.currency} ${price.amount}`;
  }
};

const formatSnapshotDate = (iso: string): string => {
  const date: Date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};

const QueryProductCard = ({
  product,
  favorite,
  favoritePending,
  onToggleFavorite,
  onAddToProject,
}: QueryProductCardProps) => {
  const [tab, setTab] = useState<string>('specs');
  const categoryLabel: string = isProductCategory(product.productCategory)
    ? PRODUCT_CATEGORY_LABELS[product.productCategory]
    : product.productCategory;
  const specFailed: boolean = product.specStatus === 'failed';

  return (
    <article className="rise rounded-lg border border-border bg-card p-5 transition-colors duration-200 hover:border-primary/60">
      <header className="flex items-start justify-between gap-4">
        <div className="min-w-0 space-y-1.5">
          <h3 className="break-words text-base font-semibold text-foreground">
            {product.productName}
          </h3>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
            <span>
              SKU{' '}
              <span className="tnum text-foreground">{product.sku}</span>
            </span>
            <span>
              型号{' '}
              <span className="tnum text-foreground">
                {product.model ?? '未标注'}
              </span>
            </span>
            <Badge variant="outline">{categoryLabel}</Badge>
          </div>
          {product.productUrl ? (
            <UniversalLink
              to={product.productUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
            >
              <ExternalLink className="size-3.5" strokeWidth={1.75} />
              打开商品页
            </UniversalLink>
          ) : (
            <p className="text-xs text-muted-foreground">未配置商品链接</p>
          )}
          <p className="text-xs leading-relaxed text-muted-foreground">
            {product.price ? (
              <>
                商城价{' '}
                <span className="tnum text-sm font-semibold text-foreground">
                  {formatPrice(product.price)}
                </span>
                {product.priceFetchedAt ? (
                  <span className="ml-2">
                    快照{' '}
                    <span className="tnum">
                      {formatSnapshotDate(product.priceFetchedAt)}
                    </span>
                  </span>
                ) : null}
                <span className="ml-2">报价前请再确认现价与库存</span>
              </>
            ) : (
              '商详页没有可用报价，价格以官方商品页为准'
            )}
          </p>
        </div>

        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={
            favorite ? `取消收藏 ${product.productName}` : `收藏 ${product.productName}`
          }
          aria-pressed={favorite}
          disabled={favoritePending}
          onClick={() => onToggleFavorite(product, !favorite)}
        >
          <Star
            className={cn(
              'size-4',
              favorite ? 'fill-primary text-primary' : 'text-muted-foreground',
            )}
            strokeWidth={1.75}
          />
        </Button>
      </header>

      <Tabs value={tab} onValueChange={setTab} className="mt-4">
        <TabsList>
          <TabsTrigger value="specs">规格</TabsTrigger>
          <TabsTrigger value="parts">
            箱内清单
            <span className="tnum text-xs text-muted-foreground">
              {product.partList.length}
            </span>
          </TabsTrigger>
          <TabsTrigger value="accessories">
            可选配与定制
            <span className="tnum text-xs text-muted-foreground">
              {product.accessories.length}
            </span>
          </TabsTrigger>
        </TabsList>

        <TabsContent value="specs" className="pt-3">
          {product.specStatus === 'ok' && product.specs.length > 0 ? (
            <dl className="grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-2">
              {product.specs.map((row: CustomSpecRow, index: number) => (
                <div
                  key={`spec-${index}`}
                  className="flex flex-col gap-0.5 border-b border-border pb-2"
                >
                  <dt className="text-xs text-muted-foreground">{row.label}</dt>
                  <dd className="tnum break-words text-sm text-foreground">
                    {row.value}
                  </dd>
                </div>
              ))}
            </dl>
          ) : (
            <div
              className={cn(
                'rounded-md border p-4 text-xs leading-relaxed',
                specFailed
                  ? 'border-destructive/40 bg-destructive/5 text-destructive'
                  : 'border-dashed border-border text-muted-foreground',
              )}
            >
              <p>
                {product.specNote ??
                  (specFailed
                    ? '商详页规格抓取失败。'
                    : '商详页没有规格数据。')}
              </p>
              {specFailed ? (
                <p className="mt-1 text-muted-foreground">
                  可以先看箱内清单与可选配，稍后重新查询会再次抓取商详页。
                </p>
              ) : null}
            </div>
          )}
        </TabsContent>

        <TabsContent value="parts" className="pt-3">
          {product.partList.length > 0 ? (
            <div className="space-y-2">
              <ul className="space-y-1.5">
                {product.partList.map((item: string, index: number) => (
                  <li
                    key={`part-${index}`}
                    className="flex gap-2 text-sm leading-relaxed text-foreground"
                  >
                    <span className="tnum mt-0.5 w-6 shrink-0 text-xs text-muted-foreground">
                      {String(index + 1).padStart(2, '0')}
                    </span>
                    <span className="min-w-0 break-words">{item}</span>
                  </li>
                ))}
              </ul>
              <p className="text-xs text-muted-foreground">
                这份清单是该型号的随机标配物料，清单外的配件不随货。
              </p>
            </div>
          ) : (
            <p className="rounded-md border border-dashed border-border p-4 text-xs leading-relaxed text-muted-foreground">
              商详页没有箱内清单数据。需要确认随货配件时，按商详页或产品同事的口径回复客户。
            </p>
          )}
        </TabsContent>

        <TabsContent value="accessories" className="pt-3">
          {product.accessories.length > 0 ? (
            <ul className="space-y-3">
              {product.accessories.map((accessory: CustomAccessory) => (
                <QueryAccessoryItem key={accessory.id} accessory={accessory} />
              ))}
            </ul>
          ) : (
            <p className="rounded-md border border-dashed border-border p-4 text-xs leading-relaxed text-muted-foreground">
              还没有可选配数据，先去「待审核配件」抓取该型号的 wiki 与手册，审核通过后会出现在这里。
            </p>
          )}
        </TabsContent>
      </Tabs>

      <footer className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
        <p className="text-xs text-muted-foreground">
          箱内清单 <span className="tnum">{product.partList.length}</span> 项 ·
          可选配 <span className="tnum">{product.accessories.length}</span> 项
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="ghost" size="sm" asChild>
            <Link
              to={`/chat?q=${encodeURIComponent(
                `客户在了解 ${product.productName}（SKU ${product.sku}），请说明这款产品的定位、关键规格与常见选配建议`,
              )}`}
            >
              <Sparkles strokeWidth={1.75} />
              问 AI
            </Link>
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onAddToProject(product)}
          >
            <PackagePlus strokeWidth={1.75} />
            加入定制项目
          </Button>
        </div>
      </footer>
    </article>
  );
};

export default QueryProductCard;
