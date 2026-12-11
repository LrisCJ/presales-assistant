import { ExternalLink } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import {
  CUSTOM_CATEGORY_LABELS,
  CUSTOM_ITEM_TYPE_LABELS,
  type CustomAccessory,
  type CustomItemType,
} from '@shared/api.interface';
import { UniversalLink } from '@lark-apaas/client-toolkit/components/UniversalLink';

interface QueryAccessoryItemProps {
  accessory: CustomAccessory;
  showHost?: boolean;
}

const ITEM_TYPE_VARIANTS: Record<
  CustomItemType,
  'default' | 'secondary' | 'outline'
> = {
  optional: 'secondary',
  included: 'outline',
  custom: 'default',
  alternative: 'secondary',
};

interface AccessoryFieldProps {
  label: string;
  value: string;
}

const AccessoryField = ({ label, value }: AccessoryFieldProps) => (
  <div className="flex gap-2 text-xs leading-relaxed">
    <span className="w-14 shrink-0 text-muted-foreground">{label}</span>
    <span className="min-w-0 break-words text-foreground">{value}</span>
  </div>
);

const QueryAccessoryItem = ({
  accessory,
  showHost = false,
}: QueryAccessoryItemProps) => {
  const hostLabel: string | null = accessory.hostModel ?? accessory.hostSku;
  const hasNote: boolean = Boolean(
    accessory.interfaceNote || accessory.specNote || accessory.applicableNote,
  );

  return (
    <li className="rounded-md border border-border p-4 transition-colors duration-200 hover:border-primary/60">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-medium text-foreground">
          {accessory.name}
        </span>
        <Badge variant={ITEM_TYPE_VARIANTS[accessory.itemType]}>
          {CUSTOM_ITEM_TYPE_LABELS[accessory.itemType]}
        </Badge>
        <Badge variant="outline">
          {CUSTOM_CATEGORY_LABELS[accessory.category]}
        </Badge>
      </div>

      <p className="mt-1 text-xs text-muted-foreground">
        SKU{' '}
        <span className="tnum text-foreground">
          {accessory.sku ?? '未配置'}
        </span>
        {showHost && hostLabel ? (
          <>
            <span className="mx-1.5">·</span>
            适用型号 <span className="tnum text-foreground">{hostLabel}</span>
          </>
        ) : null}
      </p>

      <div className="mt-2.5 space-y-1">
        {accessory.interfaceNote ? (
          <AccessoryField label="接口" value={accessory.interfaceNote} />
        ) : null}
        {accessory.specNote ? (
          <AccessoryField label="规格" value={accessory.specNote} />
        ) : null}
        {accessory.applicableNote ? (
          <AccessoryField label="适用" value={accessory.applicableNote} />
        ) : null}
        {!hasNote ? (
          <p className="text-xs text-muted-foreground">
            目录里还没登记接口与规格说明，可对着来源页确认后再补。
          </p>
        ) : null}
      </div>

      {accessory.sourceUrl ? (
        <UniversalLink
          to={accessory.sourceUrl}
          target="_blank"
          rel="noreferrer"
          className="mt-2 inline-flex items-center gap-1 text-xs text-primary hover:underline"
        >
          <ExternalLink className="size-3.5" strokeWidth={1.75} />
          查看来源{accessory.sourceNote ? `：${accessory.sourceNote}` : ''}
        </UniversalLink>
      ) : accessory.sourceNote ? (
        <p className="mt-2 text-xs text-muted-foreground">
          来源：{accessory.sourceNote}
        </p>
      ) : null}
    </li>
  );
};

export default QueryAccessoryItem;
