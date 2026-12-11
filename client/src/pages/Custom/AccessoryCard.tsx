import type { FC } from 'react';
import { ExternalLink, Link2, SlidersHorizontal } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  CUSTOM_CATEGORY_LABELS,
  CUSTOM_ITEM_TYPE_LABELS,
} from '@shared/api.interface';
import type { CustomAccessory } from '@shared/api.interface';
import { UniversalLink } from '@lark-apaas/client-toolkit/components/UniversalLink';

interface AccessoryCardProps {
  accessory: CustomAccessory;
}

const AccessoryCard: FC<AccessoryCardProps> = ({ accessory }) => {
  const hostModel: string = accessory.hostModel?.trim() || '通用';
  const hostSku: string | null = accessory.hostSku?.trim() || null;
  const sourceLabel: string = accessory.sourceNote?.trim() || '查看来源';

  return (
    <article className="rise flex flex-col gap-3 rounded-lg border border-border bg-card p-5 transition-colors duration-200 hover:border-primary hover:bg-accent/30">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <h3 className="min-w-0 truncate text-sm font-medium text-foreground">
          {accessory.name}
        </h3>
        <div className="ml-auto flex shrink-0 flex-wrap items-center gap-2">
          <Badge variant="secondary">
            {CUSTOM_ITEM_TYPE_LABELS[accessory.itemType]}
          </Badge>
          <Badge variant="outline">
            {CUSTOM_CATEGORY_LABELS[accessory.category]}
          </Badge>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted-foreground">
        <span className="flex items-center gap-1">
          SKU
          <span className="tnum text-foreground">
            {accessory.sku ?? '未提供'}
          </span>
        </span>
        <span className="flex items-center gap-1">
          <SlidersHorizontal className="size-3.5 shrink-0" strokeWidth={1.75} />
          适用型号
          <span className="tnum text-foreground">{hostModel}</span>
        </span>
        {hostSku ? (
          <span className="flex items-center gap-1">
            主机 SKU
            <span className="tnum text-foreground">{hostSku}</span>
          </span>
        ) : null}
      </div>

      <div className="space-y-1.5 text-xs leading-5">
        {accessory.interfaceNote ? (
          <p className="break-words text-muted-foreground">
            <span className="text-foreground">接口：</span>
            {accessory.interfaceNote}
          </p>
        ) : null}
        {accessory.specNote ? (
          <p className="break-words text-muted-foreground">
            <span className="text-foreground">规格：</span>
            {accessory.specNote}
          </p>
        ) : null}
        {accessory.applicableNote ? (
          <p className="break-words text-muted-foreground">
            <span className="text-foreground">适用条件：</span>
            {accessory.applicableNote}
          </p>
        ) : null}
      </div>

      <div className="mt-auto flex flex-wrap items-center gap-2 border-t border-border pt-3">
        {accessory.sourceUrl ? (
          <UniversalLink
            to={accessory.sourceUrl}
            target="_blank"
            rel="noreferrer"
            aria-label={`打开来源 ${sourceLabel}`}
            className="flex min-w-0 items-center gap-1 text-xs text-primary transition-colors duration-200 hover:underline"
          >
            <Link2 className="size-3.5 shrink-0" strokeWidth={1.75} />
            <span className="truncate">{sourceLabel}</span>
          </UniversalLink>
        ) : (
          <span className="text-xs text-muted-foreground">未记录来源</span>
        )}
        {accessory.productUrl ? (
          <Button asChild variant="outline" size="sm" className="ml-auto">
            <UniversalLink
              to={accessory.productUrl}
              target="_blank"
              rel="noreferrer"
              aria-label={`打开商品页 ${accessory.name}`}
            >
              <ExternalLink className="size-3.5" strokeWidth={1.75} />
              打开商品页
            </UniversalLink>
          </Button>
        ) : null}
      </div>
    </article>
  );
};

export default AccessoryCard;
