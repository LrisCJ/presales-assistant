import { useCallback, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AlertCircle, Plus, ScrollText } from 'lucide-react';
import { toast } from 'sonner';

import { logger } from '@lark-apaas/client-toolkit/logger';

import PageHeader from '@/components/presales/PageHeader';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import { Skeleton } from '@/components/ui/skeleton';
import {
  AnswerStreamStalledError,
  fetchAiContext,
  streamAiAnswer,
  useCreateRecord,
  useDocs,
} from '@/api/presales';
import { getApiErrorMessage } from '@/lib/api-error';
import type { AiContextDoc, CreateRecordRequest } from '@shared/api.interface';
import RecentSolutions from './RecentSolutions';
import SolutionPanel, { type SolutionFormValues } from './SolutionPanel';
import SolutionResult, { type SolutionPhase } from './SolutionResult';

interface GenerationRequest {
  customer: string;
  industry: string;
  question: string;
  docIds: string[];
}

const buildDefaultTitle = (customer: string): string => {
  const name = customer.trim();
  return name ? `${name} 技术支持方案` : '技术支持方案';
};

const SolutionPageSkeleton = () => (
  <div className="grid gap-4 xl:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
    <div className="space-y-4 rounded-lg border border-border bg-card p-5 shadow-sm">
      {[0, 1, 2, 3].map((row: number) => (
        <div key={row} className="space-y-2">
          <Skeleton className="h-3 w-24" />
          <Skeleton className={row === 2 ? 'h-28 w-full' : 'h-9 w-full'} />
        </div>
      ))}
    </div>
    <div className="space-y-3 rounded-lg border border-border bg-card p-5 shadow-sm">
      <Skeleton className="h-4 w-32" />
      <Skeleton className="h-9 w-full" />
      <Skeleton className="h-3 w-full" />
      <Skeleton className="h-3 w-11/12" />
      <Skeleton className="h-3 w-4/5" />
      <Skeleton className="h-3 w-10/12" />
    </div>
  </div>
);

const SolutionPage = () => {
  const [searchParams] = useSearchParams();
  const initialQuestion: string = searchParams.get('question') ?? '';
  const docsQuery = useDocs({ page: 1, pageSize: 60, inProductLine: true });
  const createRecord = useCreateRecord();

  const [phase, setPhase] = useState<SolutionPhase>('idle');
  const [content, setContent] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [citedDocs, setCitedDocs] = useState<AiContextDoc[]>([]);
  const [title, setTitle] = useState('');
  const [savedRecordId, setSavedRecordId] = useState<string | null>(null);
  const [lastRequest, setLastRequest] = useState<GenerationRequest | null>(null);

  const runningRef = useRef(false);
  const titleTouchedRef = useRef(false);

  const runGeneration = useCallback(async (request: GenerationRequest) => {
    if (runningRef.current) return;
    runningRef.current = true;

    setPhase('generating');
    setContent('');
    setErrorMessage('');
    setCitedDocs([]);
    setSavedRecordId(null);
    setLastRequest(request);
    if (!titleTouchedRef.current) {
      setTitle(buildDefaultTitle(request.customer));
    }

    let buffer = '';
    try {
      const aiContext = await fetchAiContext({
        question: request.question,
        docIds: request.docIds.length > 0 ? request.docIds : undefined,
        mode: 'solution',
      });
      setCitedDocs(aiContext.docs);

      await streamAiAnswer({
        context: aiContext.context,
        question: request.question,
        mode: 'solution',
        onDelta: (delta: string) => {
          buffer += delta;
          setContent(buffer);
        },
      });

      if (buffer.trim().length === 0) {
        const message = '未返回方案内容，请重新生成';
        logger.warn('方案生成返回空内容', { question: request.question });
        setErrorMessage(message);
        setPhase('error');
        toast.error(message);
        return;
      }
      setPhase('done');
    } catch (error) {
      if (error instanceof AnswerStreamStalledError) {
        logger.warn('方案生成中断', { partialLength: error.partial.length });
        setErrorMessage(
          `${error.message}，左侧为已生成的部分方案（可能不完整），可重新生成。`,
        );
        setPhase('error');
        toast.error('方案生成中断', {
          description: '超过 75 秒没有新内容，已保留部分内容，可重新生成。',
        });
        return;
      }
      const message = getApiErrorMessage(error, '方案生成失败，请稍后重试');
      logger.error('生成技术支持方案失败', error);
      setErrorMessage(message);
      setPhase('error');
      toast.error(message);
    } finally {
      runningRef.current = false;
    }
  }, []);

  const handleSubmit = useCallback(
    (values: SolutionFormValues) => {
      void runGeneration({
        customer: values.customer,
        industry: values.industry,
        question: values.question,
        docIds: values.docIds,
      });
    },
    [runGeneration],
  );

  const handleRegenerate = useCallback(() => {
    if (!lastRequest) return;
    void runGeneration(lastRequest);
  }, [lastRequest, runGeneration]);

  const handleTitleChange = useCallback((value: string) => {
    titleTouchedRef.current = true;
    setTitle(value);
  }, []);

  const handleSave = useCallback(() => {
    if (!lastRequest || content.trim().length === 0) return;
    const body: CreateRecordRequest = {
      type: 'solution',
      title: title.trim() ? title.trim() : buildDefaultTitle(lastRequest.customer),
      customer: lastRequest.customer,
      input: lastRequest.question,
      content,
      docIds: citedDocs.map((doc: AiContextDoc) => doc.id),
    };
    createRecord.mutate(body, {
      onSuccess: (record) => {
        setSavedRecordId(record.id);
        toast.success('方案已保存到记录');
      },
      onError: (error: unknown) => {
        toast.error(getApiErrorMessage(error, '方案保存失败，请稍后重试'));
      },
    });
  }, [citedDocs, content, createRecord, lastRequest, title]);

  const docs = docsQuery.data?.items ?? [];
  const hasNoDocs = docsQuery.data?.total === 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title="方案生成"
        description="描述客户场景与需求，生成结构化的技术支持方案，可直接用于客户沟通。"
      />

      {docsQuery.isLoading ? <SolutionPageSkeleton /> : null}

      {docsQuery.isError ? (
        <Alert variant="destructive">
          <AlertCircle />
          <AlertTitle>产品资料加载失败</AlertTitle>
          <AlertDescription>
            <p className="break-words">
              {getApiErrorMessage(
                docsQuery.error,
                '无法读取产品资料，请稍后重试',
              )}
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="mt-2"
              onClick={() => void docsQuery.refetch()}
            >
              重新加载
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}

      {!docsQuery.isLoading && !docsQuery.isError && hasNoDocs ? (
        <div className="rounded-lg border border-border bg-card">
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <ScrollText className="size-6" />
              </EmptyMedia>
              <EmptyTitle>还没有可用的产品资料</EmptyTitle>
              <EmptyDescription>
                方案会引用产品资料中的参数与场景。先到资料库录入产品资料，再生成方案。
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Button asChild size="sm">
                <Link to="/knowledge/docs">
                  <Plus className="size-4" />
                  新增产品资料
                </Link>
              </Button>
            </EmptyContent>
          </Empty>
        </div>
      ) : null}

      {!docsQuery.isLoading && !docsQuery.isError && !hasNoDocs ? (
        <div className="grid gap-4 xl:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] xl:items-start">
          <SolutionPanel
            docs={docs}
            isGenerating={phase === 'generating'}
            initialQuestion={initialQuestion}
            onSubmit={handleSubmit}
          />
          <SolutionResult
            phase={phase}
            content={content}
            errorMessage={errorMessage}
            citedDocs={citedDocs}
            title={title}
            onTitleChange={handleTitleChange}
            onRegenerate={handleRegenerate}
            onSave={handleSave}
            isSaving={createRecord.isPending}
            savedRecordId={savedRecordId}
          />
        </div>
      ) : null}

      <RecentSolutions />
    </div>
  );
};

export default SolutionPage;
