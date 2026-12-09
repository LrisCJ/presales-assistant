import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import dayjs from 'dayjs';
import {
  ArrowLeft,
  Building2,
  CalendarClock,
  FileText,
  History,
  MessageSquarePlus,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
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
import { Spinner } from '@/components/ui/spinner';
import { Markdown } from '@/components/ui/markdown';
import { UserDisplay } from '@/components/business-ui/user-display';
import { RecordTypeBadge } from '@/components/presales/badges';
import { useDeleteRecord, useRecord } from '@/api/presales';
import { getApiErrorMessage } from '@/lib/api-error';

interface DocLink {
  id: string;
  name: string;
}

const formatDateTime = (value: string): string =>
  dayjs(value).format('YYYY-MM-DD HH:mm');

const getHttpStatus = (error: unknown): number | undefined => {
  if (typeof error !== 'object' || error === null) return undefined;
  const status = (error as { response?: { status?: number } }).response?.status;
  return typeof status === 'number' ? status : undefined;
};

const BackLink = () => (
  <Button asChild variant="ghost" size="sm" className="-ml-2 w-fit">
    <Link to="/records">
      <ArrowLeft className="size-4" />
      返回记录
    </Link>
  </Button>
);

const DetailSkeleton = () => (
  <div className="space-y-6">
    <Skeleton className="h-8 w-24" />
    <div className="space-y-3 border-b border-border pb-5">
      <div className="flex items-center gap-2">
        <Skeleton className="h-5 w-16 rounded-full" />
        <Skeleton className="h-3 w-24" />
      </div>
      <Skeleton className="h-7 w-2/3" />
      <div className="flex flex-wrap items-center gap-4">
        <Skeleton className="h-3 w-28" />
        <Skeleton className="h-3 w-32" />
        <Skeleton className="h-5 w-24" />
      </div>
    </div>
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_280px]">
      <div className="space-y-4">
        <div className="space-y-2.5 rounded-lg border border-border bg-card p-5">
          <Skeleton className="h-4 w-20" />
          <Skeleton className="h-3 w-full" />
          <Skeleton className="h-3 w-11/12" />
          <Skeleton className="h-3 w-3/4" />
        </div>
        <div className="space-y-2.5 rounded-lg border border-border bg-card p-5">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-3 w-full" />
          <Skeleton className="h-3 w-full" />
          <Skeleton className="h-3 w-10/12" />
          <Skeleton className="h-3 w-9/12" />
          <Skeleton className="h-3 w-2/3" />
        </div>
      </div>
      <div className="space-y-2.5 rounded-lg border border-border bg-card p-5">
        <Skeleton className="h-4 w-16" />
        <Skeleton className="h-3 w-4/5" />
        <Skeleton className="h-3 w-3/5" />
      </div>
    </div>
  </div>
);

const RecordDetailPage = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { data: record, isLoading, isError, error, refetch } = useRecord(id);
  const deleteRecord = useDeleteRecord();
  const [confirmOpen, setConfirmOpen] = useState(false);

  const handleDelete = (): void => {
    if (!record) return;
    deleteRecord.mutate(record.id, {
      onSuccess: () => {
        setConfirmOpen(false);
        toast.success('记录已删除');
        navigate('/records', { replace: true });
      },
      onError: (mutationError: unknown) => {
        toast.error(
          getApiErrorMessage(mutationError, '删除记录失败，请稍后重试'),
        );
      },
    });
  };

  if (isLoading) return <DetailSkeleton />;

  if (isError || !record) {
    const isMissing = getHttpStatus(error) === 404 || (!isError && !record);
    return (
      <div className="space-y-6">
        <BackLink />
        <div className="rounded-lg border border-border bg-card">
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <History className="size-6" />
              </EmptyMedia>
              <EmptyTitle>
                {isMissing ? '记录不存在或已删除' : '记录加载失败'}
              </EmptyTitle>
              <EmptyDescription>
                {isMissing
                  ? '这条记录可能已被删除，或链接地址不正确。回到记录列表选择其他记录。'
                  : getApiErrorMessage(error, '请检查网络后重试')}
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              {isMissing ? (
                <Button asChild>
                  <Link to="/records">回到记录</Link>
                </Button>
              ) : (
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <Button variant="outline" onClick={() => void refetch()}>
                    <RefreshCw className="size-4" />
                    重新加载
                  </Button>
                  <Button asChild variant="ghost">
                    <Link to="/records">回到记录</Link>
                  </Button>
                </div>
              )}
            </EmptyContent>
          </Empty>
        </div>
      </div>
    );
  }

  const isQuestion = record.type === 'question';
  const inputLabel = isQuestion ? '客户问题' : '客户需求';
  const contentLabel = isQuestion ? '回答' : '技术方案';

  const docLinks: DocLink[] = record.docIds.map(
    (docId: string, index: number): DocLink => ({
      id: docId,
      name: record.docNames[index] ?? '未命名技术资料',
    }),
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <BackLink />
        <div className="flex flex-wrap items-center gap-2">
          {isQuestion ? (
            <Button asChild variant="outline" size="sm">
              <Link to={`/chat?record=${record.id}`}>
                <MessageSquarePlus className="size-4" />
                继续提问
              </Link>
            </Button>
          ) : null}
          <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
          <AlertDialogTrigger asChild>
            <Button variant="outline" size="sm" className="text-destructive">
              <Trash2 className="size-4" />
              删除记录
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>删除这条记录？</AlertDialogTitle>
              <AlertDialogDescription>
                这条
                {isQuestion ? '售前问答' : '技术方案'}
                记录会从团队记录中移除，删除后无法恢复。
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={deleteRecord.isPending}>
                取消
              </AlertDialogCancel>
              <Button
                variant="destructive"
                onClick={handleDelete}
                disabled={deleteRecord.isPending}
              >
                {deleteRecord.isPending ? (
                  <Spinner className="size-4" />
                ) : (
                  <Trash2 className="size-4" />
                )}
                {deleteRecord.isPending ? '删除中…' : '删除记录'}
              </Button>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
        </div>
      </div>

      <header className="space-y-3 border-b border-border pb-5">
        <div className="flex flex-wrap items-center gap-2">
          <RecordTypeBadge type={record.type} />
          <span className="tnum text-[11px] text-muted-foreground">
            {formatDateTime(record.createdAt)}
          </span>
        </div>
        <h1 className="font-display text-2xl break-words text-foreground">
          {record.title}
        </h1>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-muted-foreground">
          <span className="inline-flex min-w-0 items-center gap-1.5">
            <Building2 className="size-3.5 shrink-0" />
            <span className="truncate">
              {record.customer ?? '未填写客户'}
            </span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <CalendarClock className="size-3.5 shrink-0" />
            <span className="tnum">{formatDateTime(record.createdAt)}</span>
          </span>
          <span className="inline-flex min-w-0 items-center gap-1.5">
            {record.createdBy ? (
              <UserDisplay value={[record.createdBy]} size="small" />
            ) : (
              <span>未记录创建人</span>
            )}
          </span>
        </div>
      </header>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_280px] lg:items-start">
        <div className="space-y-4">
          <section className="space-y-3 rounded-lg border border-border bg-card p-5">
            <h2 className="scale-rule text-sm font-medium text-foreground">
              {inputLabel}
            </h2>
            <p className="text-sm leading-6 break-words whitespace-pre-wrap text-foreground/85">
              {record.input}
            </p>
          </section>

          <section className="space-y-3 rounded-lg border border-border bg-card p-5">
            <h2 className="scale-rule text-sm font-medium text-foreground">
              {contentLabel}
            </h2>
            <Markdown className="text-sm leading-6">{record.content}</Markdown>
          </section>
        </div>

        <aside className="rounded-lg border border-border bg-card p-5">
          <h2 className="scale-rule mb-3 text-sm font-medium text-foreground">
            引用资料
          </h2>
          {docLinks.length > 0 ? (
            <ul className="space-y-1">
              {docLinks.map((doc) => (
                <li key={doc.id}>
                  <Link
                    to={`/docs/${doc.id}`}
                    className="flex items-start gap-2 rounded-md px-2 py-1.5 text-xs text-foreground transition-colors duration-200 hover:bg-accent hover:text-accent-foreground"
                  >
                    <FileText className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
                    <span className="min-w-0 break-words">{doc.name}</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs leading-5 text-muted-foreground">
              这条{isQuestion ? '问答' : '方案'}
              记录生成时没有引用技术资料。
            </p>
          )}
        </aside>
      </div>
    </div>
  );
};

export default RecordDetailPage;
