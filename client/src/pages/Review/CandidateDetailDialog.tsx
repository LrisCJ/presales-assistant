import type { FC } from 'react';
import type { LucideIcon } from 'lucide-react';
import { ExternalLink, FileText, ListChecks, Package } from 'lucide-react';

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import type { LinkCandidate } from '@shared/api.interface';

import CandidateStatusBadge from './status';
import { UniversalLink } from '@lark-apaas/client-toolkit/components/UniversalLink';

interface DetailBlockProps {
  title: string;
  icon: LucideIcon;
  lines: string[];
  emptyText: string;
}

const DetailBlock: FC<DetailBlockProps> = ({
  title,
  icon: Icon,
  lines,
  emptyText,
}: DetailBlockProps) => (
  <section className="space-y-2">
    <div className="flex items-center gap-2">
      <Icon className="size-4 shrink-0 text-primary" />
      <h3 className="text-[13px] font-medium text-foreground">{title}</h3>
      <span className="tnum text-[11px] text-muted-foreground">
        {lines.length} 条
      </span>
    </div>
    {lines.length > 0 ? (
      <ul className="space-y-1 rounded-md border border-border bg-muted/40 p-3">
        {lines.map((line: string, index: number) => (
          <li
            key={`${title}-${index}`}
            className="text-xs leading-5 break-words text-foreground/85"
          >
            {line}
          </li>
        ))}
      </ul>
    ) : (
      <p className="rounded-md border border-dashed border-border bg-muted/20 p-3 text-xs text-muted-foreground">
        {emptyText}
      </p>
    )}
  </section>
);

interface CandidateDetailDialogProps {
  candidate: LinkCandidate | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const CandidateDetailDialog: FC<CandidateDetailDialogProps> = ({
  candidate,
  open,
  onOpenChange,
}: CandidateDetailDialogProps) => {
  if (!candidate) return null;

  const displayName: string =
    candidate.productName?.trim() ||
    candidate.pageTitle?.trim() ||
    '未命名产品';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-2 pr-6 text-left">
            <span className="min-w-0 break-words">{displayName}</span>
            <CandidateStatusBadge status={candidate.status} />
          </DialogTitle>
          <DialogDescription className="space-y-1 text-left">
            <span className="flex flex-wrap items-center gap-2">
              <span className="tnum text-xs">
                {candidate.sku ?? '未匹配 SKU'}
              </span>
              <span className="text-xs">
                被问到 <span className="tnum">{candidate.hitCount}</span> 次
              </span>
            </span>
            <UniversalLink
              to={candidate.productUrl}
              target="_blank"
              rel="noreferrer"
              className="flex min-w-0 items-center gap-1 text-xs text-primary hover:underline"
            >
              <ExternalLink className="size-3.5 shrink-0" />
              <span className="truncate break-all">
                {candidate.productUrl}
              </span>
            </UniversalLink>
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <DetailBlock
            title="商详页规格"
            icon={ListChecks}
            lines={candidate.specLines}
            emptyText="这次没有从商详页抓到规格表原文。"
          />
          <DetailBlock
            title="出货清单"
            icon={Package}
            lines={candidate.partLines}
            emptyText="这次没有从商详页抓到出货清单原文。"
          />
          <DetailBlock
            title="可用文档"
            icon={FileText}
            lines={candidate.docLines}
            emptyText="这次没有从商详页抓到可下载的文档链接。"
          />
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
          >
            关闭
          </Button>
          <Button asChild>
            <UniversalLink to={candidate.productUrl} target="_blank" rel="noreferrer">
              打开商详页
              <ExternalLink className="size-3.5" />
            </UniversalLink>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default CandidateDetailDialog;
