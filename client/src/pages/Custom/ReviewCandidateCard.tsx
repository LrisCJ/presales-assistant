import { useState } from 'react';
import type { FC } from 'react';
import dayjs from 'dayjs';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Cpu,
  Link2,
  ListChecks,
  X,
} from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import {
  CUSTOM_CANDIDATE_STATUS_LABELS,
  CUSTOM_CATEGORIES,
  CUSTOM_CATEGORY_LABELS,
  CUSTOM_ITEM_TYPES,
  CUSTOM_ITEM_TYPE_LABELS,
  isCustomCategory,
  isCustomItemType,
} from '@shared/api.interface';
import type {
  CustomAccessoryCandidate,
  CustomAccessoryDraft,
  CustomCategory,
  CustomItemType,
} from '@shared/api.interface';
import { UniversalLink } from '@lark-apaas/client-toolkit/components/UniversalLink';

const SOURCE_KIND_LABELS: Record<string, string> = {
  wiki: 'Wiki',
  manual: '手册',
  page: '页面',
};

const formatDateTime = (value: string | null): string => {
  if (!value) return '—';
  const parsed = dayjs(value);
  return parsed.isValid() ? parsed.format('YYYY-MM-DD HH:mm') : '—';
};

interface ReviewCandidateCardProps {
  candidate: CustomAccessoryCandidate;
  approving: boolean;
  onApprove: (
    candidate: CustomAccessoryCandidate,
    items: CustomAccessoryDraft[],
  ) => void;
  onReject: (candidate: CustomAccessoryCandidate) => void;
}

const ReviewCandidateCard: FC<ReviewCandidateCardProps> = ({
  candidate,
  approving,
  onApprove,
  onReject,
}) => {
  const [expanded, setExpanded] = useState<boolean>(false);
  const [items, setItems] = useState<CustomAccessoryDraft[]>(candidate.items);

  const sourceTitle: string = candidate.sourceTitle?.trim() || '未命名来源';
  const sourceKindLabel: string =
    SOURCE_KIND_LABELS[candidate.sourceKind] ?? candidate.sourceKind;
  const isPending: boolean = candidate.status === 'pending';
  const missingSkuCount: number = items.filter(
    (item: CustomAccessoryDraft) => (item.sku ?? '').trim().length === 0,
  ).length;

  const updateItem = (
    index: number,
    patch: Partial<CustomAccessoryDraft>,
  ): void => {
    setItems((current: CustomAccessoryDraft[]) =>
      current.map((item: CustomAccessoryDraft, itemIndex: number) =>
        itemIndex === index ? { ...item, ...patch } : item,
      ),
    );
  };

  const handleItemTypeChange = (index: number, value: string): void => {
    if (!isCustomItemType(value)) return;
    updateItem(index, { itemType: value });
  };

  const handleCategoryChange = (index: number, value: string): void => {
    if (!isCustomCategory(value)) return;
    updateItem(index, { category: value });
  };

  return (
    <article className="rise flex flex-col gap-3 rounded-lg border border-border bg-card p-5 transition-colors duration-200 hover:border-primary hover:bg-accent/30">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="secondary">{sourceKindLabel}</Badge>
        <Badge variant="outline">
          {CUSTOM_CANDIDATE_STATUS_LABELS[candidate.status]}
        </Badge>
        <span className="tnum ml-auto text-[11px] text-muted-foreground">
          {formatDateTime(candidate.createdAt)}
        </span>
      </div>

      <div className="min-w-0 space-y-1">
        <h3 className="truncate text-sm font-medium text-foreground">
          {sourceTitle}
        </h3>
        {candidate.sourceUrl ? (
          <UniversalLink
            to={candidate.sourceUrl}
            target="_blank"
            rel="noreferrer"
            aria-label={`打开来源 ${sourceTitle}`}
            className="flex min-w-0 items-center gap-1 text-xs text-primary transition-colors duration-200 hover:underline"
          >
            <Link2 className="size-3.5 shrink-0" strokeWidth={1.75} />
            <span className="truncate">{candidate.sourceUrl}</span>
          </UniversalLink>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted-foreground">
        <span className="flex items-center gap-1">
          <Cpu className="size-3.5 shrink-0" strokeWidth={1.75} />
          型号
          <span className="tnum text-foreground">
            {candidate.hostModel ?? '—'}
          </span>
        </span>
        <span className="flex items-center gap-1">
          主机 SKU
          <span className="tnum text-foreground">
            {candidate.hostSku ?? '—'}
          </span>
        </span>
        <span className="flex items-center gap-1">
          <ListChecks className="size-3.5 shrink-0" strokeWidth={1.75} />
          抽取
          <span className="tnum text-foreground">{items.length}</span>
          条
        </span>
      </div>

      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="self-start px-1 text-primary hover:text-primary"
        aria-expanded={expanded}
        onClick={() => setExpanded((current: boolean) => !current)}
      >
        {expanded ? (
          <ChevronUp className="size-3.5" strokeWidth={1.75} />
        ) : (
          <ChevronDown className="size-3.5" strokeWidth={1.75} />
        )}
        {expanded ? '收起条目' : '展开条目'}
      </Button>

      {expanded ? (
        items.length === 0 ? (
          <p className="rounded-md bg-secondary/40 p-3 text-xs text-muted-foreground">
            这次抽取没有解析到可用条目。
          </p>
        ) : isPending ? (
          <ul className="space-y-3 rounded-md bg-secondary/40 p-3">
            {items.map((item: CustomAccessoryDraft, index: number) => (
              <li
                key={`${item.name}-${index}`}
                className="space-y-3 border-b border-border pb-3 last:border-b-0 last:pb-0"
              >
                <p className="break-words text-xs font-medium text-foreground">
                  {item.name}
                </p>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <span className="text-[11px] font-medium text-muted-foreground">
                      SKU
                    </span>
                    <Input
                      value={item.sku ?? ''}
                      aria-label={`${item.name} 的 SKU`}
                      placeholder="如 114993029"
                      className="tnum h-8"
                      onChange={(event: React.ChangeEvent<HTMLInputElement>) =>
                        updateItem(index, {
                          sku:
                            event.target.value.length > 0
                              ? event.target.value
                              : null,
                        })
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <span className="text-[11px] font-medium text-muted-foreground">
                      商品链接
                    </span>
                    <Input
                      value={item.productUrl ?? ''}
                      aria-label={`${item.name} 的商品链接`}
                      placeholder="https://www.seeedstudio.com/..."
                      className="h-8"
                      onChange={(event: React.ChangeEvent<HTMLInputElement>) =>
                        updateItem(index, {
                          productUrl:
                            event.target.value.length > 0
                              ? event.target.value
                              : null,
                        })
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <span className="text-[11px] font-medium text-muted-foreground">
                      类型
                    </span>
                    <Select
                      value={item.itemType}
                      onValueChange={(value: string) =>
                        handleItemTypeChange(index, value)
                      }
                    >
                      <SelectTrigger
                        className="h-8 w-full"
                        aria-label={`${item.name} 的类型`}
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {CUSTOM_ITEM_TYPES.map((value: CustomItemType) => (
                          <SelectItem key={value} value={value}>
                            {CUSTOM_ITEM_TYPE_LABELS[value]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <span className="text-[11px] font-medium text-muted-foreground">
                      类别
                    </span>
                    <Select
                      value={item.category}
                      onValueChange={(value: string) =>
                        handleCategoryChange(index, value)
                      }
                    >
                      <SelectTrigger
                        className="h-8 w-full"
                        aria-label={`${item.name} 的类别`}
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {CUSTOM_CATEGORIES.map((value: CustomCategory) => (
                          <SelectItem key={value} value={value}>
                            {CUSTOM_CATEGORY_LABELS[value]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <span className="text-[11px] font-medium text-muted-foreground">
                      接口
                    </span>
                    <Input
                      value={item.interfaceNote ?? ''}
                      aria-label={`${item.name} 的接口`}
                      placeholder="如 M.2 2280 / mini PCIe"
                      className="h-8"
                      onChange={(event: React.ChangeEvent<HTMLInputElement>) =>
                        updateItem(index, {
                          interfaceNote:
                            event.target.value.length > 0
                              ? event.target.value
                              : null,
                        })
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <span className="text-[11px] font-medium text-muted-foreground">
                      规格
                    </span>
                    <Input
                      value={item.specNote ?? ''}
                      aria-label={`${item.name} 的规格`}
                      placeholder="如 4G Cat 4，带 SIM 卡槽"
                      className="h-8"
                      onChange={(event: React.ChangeEvent<HTMLInputElement>) =>
                        updateItem(index, {
                          specNote:
                            event.target.value.length > 0
                              ? event.target.value
                              : null,
                        })
                      }
                    />
                  </div>
                  <div className="space-y-1.5 sm:col-span-2">
                    <span className="text-[11px] font-medium text-muted-foreground">
                      适用条件
                    </span>
                    <Textarea
                      value={item.applicableNote ?? ''}
                      aria-label={`${item.name} 的适用条件`}
                      placeholder="如 仅 J4012 与 J4011，需 19V 供电"
                      className="min-h-16"
                      onChange={(event: React.ChangeEvent<HTMLTextAreaElement>) =>
                        updateItem(index, {
                          applicableNote:
                            event.target.value.length > 0
                              ? event.target.value
                              : null,
                        })
                      }
                    />
                  </div>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <ul className="space-y-2 rounded-md bg-secondary/40 p-3">
            {items.map((item: CustomAccessoryDraft, index: number) => (
              <li
                key={`${item.sku ?? item.name}-${index}`}
                className="space-y-1 border-b border-border pb-2 text-xs leading-5 last:border-b-0 last:pb-0"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="min-w-0 break-words font-medium text-foreground">
                    {item.name}
                  </span>
                  <span className="tnum text-muted-foreground">
                    {item.sku ?? '未提供 SKU'}
                  </span>
                  <Badge variant="secondary">
                    {CUSTOM_ITEM_TYPE_LABELS[item.itemType]}
                  </Badge>
                  <Badge variant="outline">
                    {CUSTOM_CATEGORY_LABELS[item.category]}
                  </Badge>
                </div>
                {item.interfaceNote ? (
                  <p className="break-words text-muted-foreground">
                    <span className="text-foreground">接口：</span>
                    {item.interfaceNote}
                  </p>
                ) : null}
                {item.specNote ? (
                  <p className="break-words text-muted-foreground">
                    <span className="text-foreground">规格：</span>
                    {item.specNote}
                  </p>
                ) : null}
                {item.applicableNote ? (
                  <p className="break-words text-muted-foreground">
                    <span className="text-foreground">适用条件：</span>
                    {item.applicableNote}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        )
      ) : null}

      <div className="mt-auto flex flex-col gap-2 border-t border-border pt-3">
        {isPending ? (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                disabled={approving}
                aria-label={`通过并入库 ${sourceTitle}`}
                onClick={() => onApprove(candidate, items)}
              >
                <Check className="size-3.5" strokeWidth={1.75} />
                {approving ? '入库中…' : '通过并入库'}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="text-muted-foreground hover:text-destructive"
                aria-label={`驳回 ${sourceTitle}`}
                onClick={() => onReject(candidate)}
              >
                <X className="size-3.5" strokeWidth={1.75} />
                驳回
              </Button>
            </div>
            {missingSkuCount > 0 ? (
              <p className="text-xs leading-5 text-muted-foreground">
                <span className="tnum">{missingSkuCount}</span> 条未填 SKU，
                可在入库后到配件目录补
              </p>
            ) : null}
          </>
        ) : (
          <div className="space-y-1 text-xs leading-5 text-muted-foreground">
            <p>
              {candidate.status === 'approved'
                ? '已入库到配件目录'
                : '已驳回，未写入配件目录'}
            </p>
            {candidate.reviewNote ? (
              <p className="break-words">
                <span className="text-foreground">驳回原因：</span>
                {candidate.reviewNote}
              </p>
            ) : null}
          </div>
        )}
      </div>
    </article>
  );
};

export default ReviewCandidateCard;
