import { ExternalLink } from 'lucide-react';
import { Link } from 'react-router-dom';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import type { ConsistencyIssue } from '@shared/api.interface';
import {
  CONSISTENCY_ISSUE_KIND_LABELS,
  CONSISTENCY_SOURCE_LABELS,
} from '@shared/api.interface';
import { UniversalLink } from '@lark-apaas/client-toolkit/components/UniversalLink';

interface IssueCardProps {
  issue: ConsistencyIssue;
  resolving: boolean;
  onResolve: (action: 'accept' | 'keep') => void;
}

const ConsistencyIssueCard = ({
  issue,
  resolving,
  onResolve,
}: IssueCardProps) => {
  const isConflict = issue.kind === 'conflict';
  const isFaq = issue.origin === 'faq';
  const docLink = issue.docId ? `/docs/${issue.docId}` : null;

  return (
    <article className="rounded-lg border border-border bg-card p-5 transition-colors duration-200 hover:border-primary/60">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-medium break-words text-foreground">
          {issue.paramName}
        </span>
        <Badge
          variant="outline"
          className={
            isConflict
              ? 'border-amber-300 bg-amber-50 text-amber-800'
              : 'border-primary/40 bg-secondary/60 text-foreground'
          }
        >
          {CONSISTENCY_ISSUE_KIND_LABELS[issue.kind]}
        </Badge>
        {isFaq ? (
          <Badge
            variant="outline"
            className="border-primary/40 bg-secondary/60 text-foreground"
          >
            FAQ 库
          </Badge>
        ) : null}
        <span className="text-xs text-muted-foreground">
          来源：{CONSISTENCY_SOURCE_LABELS[issue.sourceType]}
        </span>
        <span className="tnum ml-auto text-xs text-muted-foreground">
          {issue.checkedAt.slice(0, 16).replace('T', ' ')}
        </span>
      </div>

      {isConflict ? (
        <div className="mt-4 grid gap-3 md:grid-cols-2">
          <div className="rounded-md border border-border bg-muted/40 p-3">
            <p className="text-xs text-muted-foreground">
              {isFaq ? 'FAQ 回答里的值' : '资料库现值'}
            </p>
            <p className="mt-1 text-sm break-words text-foreground">
              {issue.docValue ?? '—'}
            </p>
            <p className="mt-2 text-xs break-words text-muted-foreground">
              {issue.docLocation ?? '—'}
            </p>
          </div>
          <div className="rounded-md border border-primary/30 bg-secondary/40 p-3">
            <p className="text-xs text-muted-foreground">
              {CONSISTENCY_SOURCE_LABELS[issue.sourceType]}值
            </p>
            <p className="mt-1 text-sm break-words text-foreground">
              {issue.sourceValue ?? '—'}
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
              <span className="break-words">{issue.sourceLocation ?? '—'}</span>
              {issue.sourceUrl ? (
                <UniversalLink
                  to={issue.sourceUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-primary hover:underline"
                >
                  打开来源
                  <ExternalLink className="size-3" />
                </UniversalLink>
              ) : null}
            </div>
          </div>
        </div>
      ) : (
        <div className="mt-3 rounded-md border border-border bg-muted/30 p-3">
          <p className="text-xs text-muted-foreground">已写入资料库的值</p>
          <p className="mt-1 text-sm break-words text-foreground">
            {issue.sourceValue ?? '—'}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span className="break-words">{issue.sourceLocation ?? '—'}</span>
            {docLink ? (
              <Link
                to={docLink}
                className="text-primary hover:underline"
              >
                查看资料
              </Link>
            ) : null}
          </div>
        </div>
      )}

      {isConflict && issue.status === 'pending' ? (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {isFaq ? (
            <>
              <Button
                size="sm"
                disabled={resolving}
                onClick={() => onResolve('accept')}
              >
                {resolving ? '处理中…' : '已按资料修正'}
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={resolving}
                onClick={() => onResolve('keep')}
              >
                保留 FAQ 口径
              </Button>
              <Link to="/faq" className="text-xs text-primary hover:underline">
                去修改 FAQ 回答
              </Link>
            </>
          ) : (
            <>
              <Button
                size="sm"
                disabled={resolving}
                onClick={() => onResolve('accept')}
              >
                {resolving ? '处理中…' : '采用来源值更新资料'}
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={resolving}
                onClick={() => onResolve('keep')}
              >
                保留资料值
              </Button>
              {docLink ? (
                <Link
                  to={docLink}
                  className="text-xs text-primary hover:underline"
                >
                  先核对资料
                </Link>
              ) : null}
            </>
          )}
        </div>
      ) : null}

      {isFaq && issue.status === 'pending' ? (
        <p className="mt-3 text-xs text-muted-foreground">
          按资料修正回答后点「已按资料修正」归档提醒；两者本就该不同时选「保留 FAQ 口径」。
        </p>
      ) : null}

      {!isConflict && issue.status === 'auto_filled' ? (
        <p className="mt-3 text-xs text-muted-foreground">
          该项已自动补进资料库，无需确认；如需调整可直接编辑资料。
        </p>
      ) : null}
    </article>
  );
};

export default ConsistencyIssueCard;
