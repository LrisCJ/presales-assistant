import { Link } from 'react-router-dom';
import { TriangleAlert } from 'lucide-react';

import { useConsistencySummary } from '@/api/presales';

const ConsistencyAlertBar = () => {
  const { data } = useConsistencySummary();
  const pending: number = data?.pendingConflicts ?? 0;
  const faqPending: number = data?.pendingFaqConflicts ?? 0;
  if (pending <= 0) return null;

  return (
    <div
      role="status"
      className="flex flex-wrap items-center gap-2 border-b border-amber-300 bg-amber-50 px-4 py-2 text-xs text-amber-900 sm:px-6 lg:px-8"
    >
      <TriangleAlert className="size-4 shrink-0" />
      <span>
        发现 {pending} 处待确认不一致
        {faqPending > 0
          ? `（含 ${faqPending} 处 FAQ 回答与资料库不一致）`
          : ''}
        ，确认后再更新资料或 FAQ
      </span>
      <Link
        to="/knowledge/consistency"
        className="ml-auto font-medium underline underline-offset-2 hover:text-amber-950"
      >
        去确认
      </Link>
    </div>
  );
};

export default ConsistencyAlertBar;
