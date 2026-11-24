import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  Check,
  Copy,
  FileText,
  RefreshCw,
  Save,
} from 'lucide-react';
import { toast } from 'sonner';

import DocReferenceList from '@/components/presales/DocReferenceList';
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Markdown } from '@/components/ui/markdown';
import { Skeleton } from '@/components/ui/skeleton';
import { Spinner } from '@/components/ui/spinner';
import { getApiErrorMessage } from '@/lib/api-error';
import type { AiContextDoc } from '@shared/api.interface';
import { UniversalLink } from '@lark-apaas/client-toolkit/components/UniversalLink';

export type SolutionPhase = 'idle' | 'generating' | 'done' | 'error';

interface SolutionResultProps {
  phase: SolutionPhase;
  content: string;
  errorMessage: string;
  citedDocs: AiContextDoc[];
  title: string;
  onTitleChange: (value: string) => void;
  onRegenerate: () => void;
  onSave: () => void;
  isSaving: boolean;
  savedRecordId: string | null;
}

const PHASE_LABELS: Record<SolutionPhase, string> = {
  idle: '待生成',
  generating: '生成中',
  done: '已完成',
  error: '生成失败',
};

const PHASE_CLASSES: Record<SolutionPhase, string> = {
  idle: 'bg-muted text-muted-foreground',
  generating: 'bg-status-pending-bg text-status-pending',
  done: 'bg-status-published-bg text-status-published',
  error: 'bg-status-risk-bg text-status-risk',
};

const StreamSkeleton = () => (
  <div className="space-y-3">
    <Skeleton className="h-5 w-2/5" />
    <Skeleton className="h-3 w-full" />
    <Skeleton className="h-3 w-11/12" />
    <Skeleton className="h-3 w-4/5" />
    <Skeleton className="mt-6 h-5 w-1/3" />
    <Skeleton className="h-3 w-full" />
    <Skeleton className="h-3 w-10/12" />
    <Skeleton className="h-3 w-3/4" />
  </div>
);

const SolutionResult = ({
  phase,
  content,
  errorMessage,
  citedDocs,
  title,
  onTitleChange,
  onRegenerate,
  onSave,
  isSaving,
  savedRecordId,
}: SolutionResultProps) => {
  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
    },
    [],
  );

  const hasContent = content.trim().length > 0;

  const handleCopy = async (): Promise<void> => {
    if (!hasContent) return;
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => setCopied(false), 2000);
    } catch (error) {
      toast.error(getApiErrorMessage(error, '复制失败，请手动选择文本复制'));
    }
  };

  return (
    <section className="rise flex min-h-[560px] flex-col rounded-lg border border-border bg-card p-5 shadow-sm">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 flex-1 space-y-1.5">
          <Label
            htmlFor="solution-title"
            className="text-[11px] text-muted-foreground"
          >
            方案标题
          </Label>
          <Input
            id="solution-title"
            value={title}
            onChange={(event) => onTitleChange(event.target.value)}
            placeholder="生成后自动填入，可编辑后再保存"
            maxLength={80}
            disabled={!hasContent}
            className="font-display text-base"
          />
        </div>
        <Badge
          variant="outline"
          className={`shrink-0 border-transparent text-[11px] font-medium ${PHASE_CLASSES[phase]}`}
        >
          {phase === 'generating' ? (
            <Spinner className="mr-1 size-3" />
          ) : null}
          {PHASE_LABELS[phase]}
        </Badge>
      </div>

      {phase === 'error' ? (
        <Alert variant="destructive" className="mt-4">
          <AlertCircle />
          <AlertTitle>方案生成失败</AlertTitle>
          <AlertDescription>
            <p className="break-words">{errorMessage}</p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="mt-2"
              onClick={onRegenerate}
            >
              <RefreshCw className="size-4" />
              重新生成
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}

      <div className="mt-4 max-h-[62vh] min-h-[360px] flex-1 overflow-auto rounded-lg border border-border bg-background p-4 sm:p-5">
        {!hasContent && phase === 'generating' ? <StreamSkeleton /> : null}

        {!hasContent && phase !== 'generating' && phase !== 'error' ? (
          <div className="flex h-full min-h-[320px] flex-col items-center justify-center gap-2 text-center">
            <FileText className="size-8 text-muted-foreground" />
            <p className="text-sm font-medium text-foreground">
              还没有生成方案
            </p>
            <p className="max-w-xs text-xs leading-5 text-muted-foreground">
              填写左侧的客户需求后点击「生成技术方案」，AI
              会按需求理解、推荐配置、技术指标、实施建议与风险项分段输出。
            </p>
          </div>
        ) : null}

        {hasContent ? (
          <Markdown
            className="prose-sm max-w-none break-words text-sm text-foreground [&_h1]:font-display [&_h2]:font-display [&_h2]:text-base [&_h3]:text-sm [&_pre]:overflow-x-auto [&_table]:block [&_table]:overflow-x-auto"
            components={{
              a: ({ href, children }) => (
                <UniversalLink
                  to={href}
                  target="_blank"
                  rel="noreferrer"
                  className="text-primary underline underline-offset-4"
                >
                  {children}
                </UniversalLink>
              ),
            }}
          >
            {content}
          </Markdown>
        ) : null}

        {phase === 'generating' && hasContent ? (
          <p className="mt-3 flex items-center gap-2 text-[11px] text-muted-foreground">
            <Spinner className="size-3" />
            AI 正在续写方案，内容会逐段出现
          </p>
        ) : null}
      </div>

      {citedDocs.length > 0 ? (
        <div className="mt-4">
          <DocReferenceList docs={citedDocs} />
        </div>
      ) : null}

      <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-border pt-4">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => void handleCopy()}
          disabled={!hasContent}
          aria-label="复制方案全文"
        >
          {copied ? (
            <>
              <Check className="size-4 text-status-published" />
              已复制
            </>
          ) : (
            <>
              <Copy className="size-4" />
              复制全文
            </>
          )}
        </Button>
        <Button
          type="button"
          size="sm"
          onClick={onSave}
          disabled={!hasContent || isSaving || Boolean(savedRecordId)}
          aria-label="保存方案到记录"
        >
          {isSaving ? (
            <>
              <Spinner className="size-4" />
              保存中
            </>
          ) : (
            <>
              <Save className="size-4" />
              保存方案
            </>
          )}
        </Button>
        {phase === 'done' || phase === 'error' ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onRegenerate}
            data-ai-section-type="button"
          >
            <RefreshCw className="size-4" />
            重新生成
          </Button>
        ) : null}
        {savedRecordId ? (
          <span className="flex items-center gap-1 text-xs text-muted-foreground">
            <Check className="size-3.5 text-status-published" />
            已保存
            <Link
              to="/records"
              className="text-primary underline-offset-4 hover:underline"
            >
              查看记录
            </Link>
          </span>
        ) : null}
      </div>
    </section>
  );
};

export default SolutionResult;
