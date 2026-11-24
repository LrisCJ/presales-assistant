import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Copy,
  Check,
  MessagesSquare,
  RotateCcw,
} from 'lucide-react';
import { toast } from 'sonner';

import { logger } from '@lark-apaas/client-toolkit/logger';

import DocReferenceList from '@/components/presales/DocReferenceList';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Markdown } from '@/components/ui/markdown';
import { Skeleton } from '@/components/ui/skeleton';
import { Spinner } from '@/components/ui/spinner';
import SaveRecordPanel from './SaveRecordPanel';
import type { AskRequest, AskStatus } from './types';
import type { AiContextDoc } from '@shared/api.interface';

interface AnswerViewProps {
  status: AskStatus;
  answer: string;
  docs: AiContextDoc[];
  errorMessage: string;
  request: AskRequest | null;
  onRegenerate: () => void;
}

const AnswerView = ({
  status,
  answer,
  docs,
  errorMessage,
  request,
  onRegenerate,
}: AnswerViewProps) => {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    },
    [],
  );

  const copyAnswer = async () => {
    try {
      await navigator.clipboard.writeText(answer);
      setCopied(true);
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => setCopied(false), 2000);
    } catch (error) {
      logger.error('复制回答失败', error);
      toast.error('复制失败', {
        description: '浏览器未授权访问剪贴板，请手动选中回答文本复制',
      });
    }
  };

  const question: string = request?.question ?? '';

  const renderBody = () => {
    if (status === 'error') {
      return (
        <div className="flex min-h-[240px] flex-col justify-center gap-4">
          <Alert variant="destructive" className="border-destructive/40">
            <AlertTriangle className="size-4" />
            <AlertTitle>没能生成回答</AlertTitle>
            <AlertDescription>{errorMessage}</AlertDescription>
          </Alert>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!request}
              onClick={onRegenerate}
            >
              <RotateCcw className="size-3.5" />
              重新生成
            </Button>
            <span className="text-[11px] text-muted-foreground">
              也可以修改问题或减少关联资料后再试。
            </span>
          </div>
        </div>
      );
    }

    if (status === 'preparing') {
      return (
        <div className="space-y-3" aria-busy="true">
          <p className="flex items-center gap-2 text-xs text-muted-foreground">
            <Spinner className="size-3.5 text-primary" />
            正在检索相关资料…
          </p>
          <Skeleton className="h-4 w-2/5" />
          <Skeleton className="h-3 w-full" />
          <Skeleton className="h-3 w-11/12" />
          <Skeleton className="h-3 w-4/5" />
          <Skeleton className="h-4 w-1/3" />
          <Skeleton className="h-3 w-full" />
          <Skeleton className="h-3 w-3/4" />
        </div>
      );
    }

    if (status === 'streaming' && !answer) {
      return (
        <div className="space-y-3" aria-busy="true">
          <p className="flex items-center gap-2 text-xs text-muted-foreground">
            <Spinner className="size-3.5 text-primary" />
            AI 正在组织回答…
          </p>
          <Skeleton className="h-4 w-1/3" />
          <Skeleton className="h-3 w-full" />
          <Skeleton className="h-3 w-10/12" />
          <Skeleton className="h-3 w-2/3" />
        </div>
      );
    }

    if (status === 'streaming' || status === 'done') {
      return (
        <div>
          <Markdown className="prose-sm max-w-none break-words text-sm leading-7 [&_pre]:overflow-x-auto [&_table]:block [&_table]:overflow-x-auto">
            {answer}
          </Markdown>
          {status === 'streaming' ? (
            <span
              aria-hidden="true"
              className="ml-0.5 inline-block h-4 w-[2px] animate-pulse bg-primary align-middle"
            />
          ) : null}
        </div>
      );
    }

    return (
      <div className="flex min-h-[240px] flex-col items-center justify-center gap-3 text-center">
        <span className="flex size-10 items-center justify-center rounded-lg bg-muted text-muted-foreground">
          <MessagesSquare className="size-5" />
        </span>
        <p className="text-sm font-medium text-foreground">还没有回答</p>
        <p className="max-w-xs text-xs leading-5 text-muted-foreground">
          在左侧填好客户问题，点「生成回答」，这里会逐步显示 AI 的回答与引用资料。
        </p>
      </div>
    );
  };

  const showAnswer: boolean = status === 'done' && answer.length > 0;

  return (
    <Card className="flex min-w-0 flex-col p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="scale-rule text-sm font-medium text-foreground">
          AI 回答
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          {status === 'streaming' ? (
            <span className="flex items-center gap-1.5 text-[11px] text-primary">
              <Spinner className="size-3" />
              生成中
            </span>
          ) : null}
          {showAnswer ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                void copyAnswer();
              }}
            >
              {copied ? (
                <>
                  <Check className="size-3.5 text-primary" />
                  已复制
                </>
              ) : (
                <>
                  <Copy className="size-3.5" />
                  复制回答
                </>
              )}
            </Button>
          ) : null}
        </div>
      </div>

      <div className="mt-4 min-h-[280px] max-h-[min(65vh,720px)] overflow-y-auto rounded-md border border-border bg-muted/30 p-4">
        {renderBody()}
      </div>

      {showAnswer ? (
        <div className="space-y-4">
          <div className="mt-4">
            <DocReferenceList docs={docs} />
          </div>
          <SaveRecordPanel
            question={question}
            answer={answer}
            docIds={docs.map((doc: AiContextDoc) => doc.id)}
            defaultTitle={question.slice(0, 20)}
            defaultCustomer={request?.customer ?? ''}
          />
        </div>
      ) : null}
    </Card>
  );
};

export default AnswerView;
