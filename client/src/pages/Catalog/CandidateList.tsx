import { useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { useRejectCatalogCandidate } from '@/api/catalog';
import { getApiErrorMessage } from '@/lib/api-error';
import type { CatalogCandidate } from '@shared/api.interface';
import { CATALOG_CANDIDATE_SOURCE_LABELS } from '@shared/api.interface';

interface CandidateListProps {
  candidates: CatalogCandidate[];
  onApprove: (candidate: CatalogCandidate) => void;
}

const CandidateList = ({ candidates, onApprove }: CandidateListProps) => {
  const reject = useRejectCatalogCandidate();
  const [rejectingId, setRejectingId] = useState<string>('');

  const handleReject = (candidate: CatalogCandidate): void => {
    setRejectingId(candidate.id);
    reject.mutate(
      { id: candidate.id },
      {
        onSuccess: () => {
          toast.success(`已忽略 ${candidate.model}，之后不再提示`);
        },
        onError: (error: unknown) => {
          toast.error(getApiErrorMessage(error, '忽略失败，请稍后重试'));
        },
        onSettled: () => setRejectingId(''),
      },
    );
  };

  return (
    <div className="space-y-3">
      {candidates.map((candidate: CatalogCandidate) => (
        <div
          key={candidate.id}
          className="flex flex-wrap items-start justify-between gap-4 rounded-lg border border-border bg-card p-5"
        >
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <p className="break-words text-sm font-medium text-foreground">
                {candidate.model}
              </p>
              <Badge variant="secondary">
                {CATALOG_CANDIDATE_SOURCE_LABELS[candidate.source]}
              </Badge>
              {candidate.sku ? (
                <span className="tnum text-xs text-muted-foreground">
                  SKU {candidate.sku}
                </span>
              ) : (
                <span className="text-xs text-status-pending">缺 SKU</span>
              )}
              <span className="tnum text-xs text-muted-foreground">
                命中 {candidate.hitCount} 次
              </span>
            </div>
            {candidate.sourceExcerpt ? (
              <p className="break-words text-xs leading-relaxed text-muted-foreground">
                {candidate.sourceExcerpt}
              </p>
            ) : null}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Button size="sm" onClick={() => onApprove(candidate)}>
              确认入库
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={reject.isPending && rejectingId === candidate.id}
              onClick={() => handleReject(candidate)}
            >
              {reject.isPending && rejectingId === candidate.id ? (
                <RefreshCw className="animate-spin" />
              ) : null}
              忽略
            </Button>
          </div>
        </div>
      ))}
    </div>
  );
};

export default CandidateList;
