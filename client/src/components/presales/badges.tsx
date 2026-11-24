import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import {
  DOC_CATEGORY_LABELS,
  DOC_STATUS_LABELS,
  PRESALES_RECORD_TYPE_LABELS,
} from '@shared/api.interface';
import type {
  DocCategory,
  DocStatus,
  PresalesRecordType,
} from '@shared/api.interface';

export const DocStatusBadge = ({ status }: { status: DocStatus }) => (
  <Badge
    variant="outline"
    className={cn(
      'border-transparent text-[11px] font-medium',
      status === 'published'
        ? 'bg-status-published-bg text-status-published'
        : 'bg-status-draft-bg text-status-draft',
    )}
  >
    {DOC_STATUS_LABELS[status]}
  </Badge>
);

export const DocCategoryBadge = ({
  category,
}: {
  category: DocCategory;
}) => (
  <Badge
    variant="outline"
    className="border-border bg-muted text-[11px] font-normal text-foreground/70"
  >
    {DOC_CATEGORY_LABELS[category]}
  </Badge>
);

export const RecordTypeBadge = ({ type }: { type: PresalesRecordType }) => (
  <Badge
    variant="outline"
    className={cn(
      'border-transparent text-[11px] font-medium',
      type === 'question'
        ? 'bg-accent text-accent-foreground'
        : 'bg-info/10 text-info',
    )}
  >
    {PRESALES_RECORD_TYPE_LABELS[type]}
  </Badge>
);
