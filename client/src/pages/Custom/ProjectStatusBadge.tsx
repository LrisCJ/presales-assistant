import type { FC } from 'react';

import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import {
  CUSTOM_PROJECT_STATUS_LABELS,
  type CustomProjectStatus,
} from '@shared/api.interface';

const STATUS_CLASSES: Record<CustomProjectStatus, string> = {
  draft: 'border-status-draft/30 bg-status-draft-bg text-status-draft',
  evaluating: 'border-status-pending/30 bg-status-pending-bg text-status-pending',
  quoted: 'border-info/30 bg-info/10 text-info',
  transferred: 'border-primary/30 bg-accent text-accent-foreground',
  closed: 'border-border bg-muted text-muted-foreground',
};

interface ProjectStatusBadgeProps {
  status: CustomProjectStatus;
}

const ProjectStatusBadge: FC<ProjectStatusBadgeProps> = ({ status }) => (
  <Badge
    variant="outline"
    className={cn('text-[11px] font-medium', STATUS_CLASSES[status])}
  >
    {CUSTOM_PROJECT_STATUS_LABELS[status]}
  </Badge>
);

export default ProjectStatusBadge;
