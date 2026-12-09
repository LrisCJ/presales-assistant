import type { FC } from 'react';

import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { LINK_CANDIDATE_STATUS_LABELS } from '@shared/api.interface';
import type { LinkCandidateStatus } from '@shared/api.interface';

const STATUS_CLASS: Record<LinkCandidateStatus, string> = {
  pending: 'bg-status-pending-bg text-status-pending',
  approved: 'bg-status-published-bg text-status-published',
  rejected: 'bg-status-risk-bg text-status-risk',
};

interface CandidateStatusBadgeProps {
  status: LinkCandidateStatus;
}

const CandidateStatusBadge: FC<CandidateStatusBadgeProps> = ({ status }) => (
  <Badge
    variant="outline"
    className={cn(
      'border-transparent text-[11px] font-medium',
      STATUS_CLASS[status],
    )}
  >
    {LINK_CANDIDATE_STATUS_LABELS[status]}
  </Badge>
);

export default CandidateStatusBadge;
