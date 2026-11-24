import { useCallback, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import dayjs from 'dayjs';
import { AlertTriangle, ArrowRight, BookOpenText, Plus } from 'lucide-react';
import { toast } from 'sonner';

import { logger } from '@lark-apaas/client-toolkit/logger';

import {
  fetchAiContext,
  streamAiAnswer,
  useDocs,
  useRecords,
} from '@/api/presales';
import PageHeader from '@/components/presales/PageHeader';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import { Skeleton } from '@/components/ui/skeleton';
import { getApiErrorMessage } from '@/lib/api-error';
import AnswerView from './AnswerView';
import AskPanel from './AskPanel';
import type { AskRequest, AskStatus } from './types';
import type {
  AiContextDoc,
  AiContextRequest,
  PresalesRecordSummary,
} from '@shared/api.interface';

const AskSkeleton = () => (
  <div className="grid gap-4 lg:grid-cols-[420px_minmax(0,1fr)] lg:items-start">
    <Card className="space-y-4 p-5">
      <Skeleton className="h-4 w-24" />
      <Skeleton className="h-32 w-full" />
      <Skeleton className="h-9 w-full" />
      <Skeleton className="h-9 w-full" />
      <Skeleton className="h-9 w-full" />
    </Card>
    <Card className="space-y-3 p-5">
      <Skeleton className="h-4 w-20" />
      <Skeleton className="h-[280px] w-full" />
    </Card>
  </div>
);

const AskPage = () => {
  const publishedDocsQuery = useDocs({ status: 'published', pageSize: 60 });
  const recentRecordsQuery = useRecords({ type: 'question', pageSize: 3 });

  const [status, setStatus] = useState<AskStatus>('idle');
  const [answer, setAnswer] = useState('');
  const [docs, setDocs] = useState<AiContextDoc[]>([]);
  const [errorMessage, setErrorMessage] = useState('');
  const [request, setRequest] = useState<AskRequest | null>(null);
  const [runId, setRunId] = useState(0);
  const busyRef = useRef(false);

  const generating: boolean = status === 'preparing' || status === 'streaming';

  const runGeneration = useCallback(async (values: AskRequest): Promise<void> => {
    if (busyRef.current) return;
    busyRef.current = true;

    setRequest(values);
    setRunId((previous: number) => previous + 1);
    setAnswer('');
    setDocs([]);
    setErrorMessage('');
    setStatus('preparing');

    try {
      const contextRequest: AiContextRequest = { question: values.question };
      if (values.docIds.length > 0) contextRequest.docIds = values.docIds;

      const context = await fetchAiContext(contextRequest);
      setDocs(context.docs);
      setStatus('streaming');

      let buffer = '';
      await streamAiAnswer({
        context: context.context,
        question: values.question,
        mode: 'question',
        onDelta: (delta: string) => {
          buffer += delta;
          setAnswer(buffer);
        },
      });

      if (buffer.trim().length === 0) {
        const message = 'AI 没有返回内容，请换个问法或重新生成。';
        logger.warn('售前问答返回空内容', { question: values.question });
        setStatus('error');
        setErrorMessage(message);
        toast.error('生成回答失败', { description: message });
        return;
      }

      setAnswer(buffer);
      setStatus('done');
    } catch (error) {
      const message = getApiErrorMessage(error, '生成回答失败，请稍后重试。');
      logger.error('生成售前问答失败', error);
      setStatus('error');
      setErrorMessage(message);
      toast.error('生成回答失败', { description: message });
    } finally {
      busyRef.current = false;
    }
  }, []);

  const handleSubmit = useCallback(
    (values: AskRequest) => {
      void runGeneration(values);
    },
    [runGeneration],
  );

  const handleRegenerate = useCallback(() => {
    if (request) void runGeneration(request);
  }, [request, runGeneration]);

  const publishedDocs = publishedDocsQuery.data?.items ?? [];
  const publishedTotal: number = publishedDocsQuery.data?.total ?? 0;
  const recentRecords: PresalesRecordSummary[] =
    recentRecordsQuery.data?.items ?? [];

  const renderAskArea = () => {
    if (publishedDocsQuery.isLoading) return <AskSkeleton />;

    if (publishedDocsQuery.isError) {
      return (
        <Alert variant="destructive" className="border-destructive/40">
          <AlertTriangle className="size-4" />
          <AlertTitle>资料加载失败</AlertTitle>
          <AlertDescription>
            <div className="space-y-3">
              <p>
                {getApiErrorMessage(
                  publishedDocsQuery.error,
                  '读取已发布资料失败，请稍后重试。',
                )}
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  void publishedDocsQuery.refetch();
                }}
              >
                重新加载
              </Button>
            </div>
          </AlertDescription>
        </Alert>
      );
    }

    if (publishedTotal === 0) {
      return (
        <div className="rounded-lg border border-border bg-card">
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <BookOpenText className="size-6" />
              </EmptyMedia>
              <EmptyTitle>还没有可引用的技术资料</EmptyTitle>
              <EmptyDescription>
                问答需要基于已发布的产品资料作答。先到技术资料里录入并发布产品资料，再回来提客户问题。
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Button asChild>
                <Link to="/docs">
                  <Plus className="size-4" />
                  去资料库新增资料
                </Link>
              </Button>
            </EmptyContent>
          </Empty>
        </div>
      );
    }

    return (
      <div className="grid gap-4 lg:grid-cols-[420px_minmax(0,1fr)] lg:items-start">
        <AskPanel
          docs={publishedDocs}
          docsLoading={publishedDocsQuery.isFetching}
          generating={generating}
          onSubmit={handleSubmit}
        />
        <AnswerView
          key={runId}
          status={status}
          answer={answer}
          docs={docs}
          errorMessage={errorMessage}
          request={request}
          onRegenerate={handleRegenerate}
        />
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="售前问答"
        description="把客户的技术问题贴进来，AI 基于技术资料作答，并标出引用了哪些资料。"
      />

      {renderAskArea()}

      {recentRecordsQuery.isLoading ? (
        <Card className="space-y-3 p-5">
          <Skeleton className="h-4 w-24" />
          {[0, 1, 2].map((row: number) => (
            <Skeleton key={row} className="h-9 w-full" />
          ))}
        </Card>
      ) : recentRecordsQuery.isError ? (
        <Card className="flex flex-wrap items-center justify-between gap-3 p-5">
          <p className="text-xs text-muted-foreground">
            {getApiErrorMessage(
              recentRecordsQuery.error,
              '最近问答加载失败，请稍后重试。',
            )}
          </p>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              void recentRecordsQuery.refetch();
            }}
          >
            重新加载
          </Button>
        </Card>
      ) : recentRecords.length > 0 ? (
        <Card className="p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="scale-rule text-sm font-medium text-foreground">
              最近问答
            </h2>
            <Button asChild variant="ghost" size="sm">
              <Link to="/records">
                全部记录
                <ArrowRight className="size-3.5" />
              </Link>
            </Button>
          </div>
          <ul className="mt-3 divide-y divide-border">
            {recentRecords.map((record: PresalesRecordSummary) => (
              <li key={record.id}>
                <Link
                  to={`/records/${record.id}`}
                  className="flex items-center justify-between gap-3 py-2.5 text-sm text-foreground/85 transition-colors duration-200 hover:text-primary"
                >
                  <span className="min-w-0 truncate">{record.title}</span>
                  <span className="tnum shrink-0 text-[11px] text-muted-foreground">
                    {dayjs(record.createdAt).format('MM-DD HH:mm')}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
    </div>
  );
};

export default AskPage;
