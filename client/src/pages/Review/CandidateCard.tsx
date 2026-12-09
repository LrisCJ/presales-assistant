import type { FC } from 'react';
import { Link } from 'react-router-dom';
import { Check, FileText, Link2, MessageSquare, X } from 'lucide-react';

import { Button } from '@/components/ui/button';
import type { LinkCandidate } from '@shared/api.interface';

import CandidateStatusBadge from './status';
import { formatDateTime } from './format';
import { UniversalLink } from '@lark-apaas/client-toolkit/components/UniversalLink';

interface CandidateCardProps {
  candidate: LinkCandidate;
  onOpenDetail: (candidate: LinkCandidate) => void;
  onApprove: (candidate: LinkCandidate) => void;
  onReject: (candidate: LinkCandidate) => void;
}

const CandidateCard: FC<CandidateCardProps> = ({
  candidate,
  onOpenDetail,
  onApprove,
  onReject,
}: CandidateCardProps) => {
  const displayName: string =
    candidate.productName?.trim() ||
    candidate.pageTitle?.trim() ||
    '未命名产品';
  const sku: string | null = candidate.sku?.trim() || null;
  const isPending: boolean = candidate.status === 'pending';
  const isRejected: boolean = candidate.status === 'rejected';

  return (
    <article className="rise flex flex-col rounded-lg border border-border bg-card transition-colors duration-200 hover:border-primary hover:bg-accent/30">
      <div className="flex flex-1 flex-col gap-3 p-5">
        <div className="flex flex-wrap items-center gap-2">
          <CandidateStatusBadge status={candidate.status} />
          {sku ? (
            <span className="tnum rounded-full bg-muted px-2 py-0.5 text-[11px] text-foreground/70">
              {sku}
            </span>
          ) : (
            <span className="rounded-full bg-muted/60 px-2 py-0.5 text-[11px] text-muted-foreground">
              未匹配 SKU
            </span>
          )}
          <span className="tnum ml-auto text-[11px] text-muted-foreground">
            最近出现 {formatDateTime(candidate.lastSeenAt)}
          </span>
        </div>

        <div className="min-w-0 space-y-1.5">
          <h3 className="truncate text-sm font-medium text-foreground">
            {displayName}
          </h3>
          <p className="line-clamp-2 text-xs leading-5 break-words text-muted-foreground">
            {candidate.lastQuestion ?? '暂无最近提问记录'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted-foreground">
          <span className="flex items-center gap-1">
            <FileText className="size-3.5 shrink-0" />
            <span className="tnum">{candidate.specLines.length}</span> 条规格
          </span>
          <span className="flex items-center gap-1">
            <MessageSquare className="size-3.5 shrink-0" />
            <span className="tnum">{candidate.hitCount}</span> 次被问到
          </span>
          <UniversalLink
            to={candidate.productUrl}
            target="_blank"
            rel="noreferrer"
            aria-label={`打开商详页 ${displayName}`}
            className="flex min-w-0 items-center gap-1 text-primary transition-colors duration-200 hover:underline"
          >
            <Link2 className="size-3.5 shrink-0" />
            <span className="max-w-full truncate break-all">
              {candidate.productUrl}
            </span>
          </UniversalLink>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t border-border px-5 py-2.5">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => onOpenDetail(candidate)}
          aria-label={`查看 ${displayName} 的抓取详情`}
        >
          查看详情
        </Button>
        {isPending || isRejected ? (
          <>
            <Button
              type="button"
              size="sm"
              onClick={() => onApprove(candidate)}
              aria-label={`通过并入库 ${displayName}`}
            >
              <Check className="size-3.5" />
              通过并入库
            </Button>
            {isPending ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="text-muted-foreground hover:text-destructive"
                onClick={() => onReject(candidate)}
                aria-label={`驳回 ${displayName}`}
              >
                <X className="size-3.5" />
                驳回
              </Button>
            ) : null}
          </>
        ) : null}
        {candidate.status === 'approved' && candidate.docId ? (
          <Button
            asChild
            variant="outline"
            size="sm"
            className="ml-auto"
          >
            <Link to={`/docs/${candidate.docId}`}>
              <FileText className="size-3.5" />
              查看资料
            </Link>
          </Button>
        ) : null}
      </div>
    </article>
  );
};

export default CandidateCard;
