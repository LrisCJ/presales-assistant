import { useState } from 'react';
import type { ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  BookOpenText,
  Pencil,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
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
import { UserDisplay } from '@/components/business-ui/user-display';
import {
  DocCategoryBadge,
  DocStatusBadge,
} from '@/components/presales/badges';
import PageHeader from '@/components/presales/PageHeader';
import { useDeleteDoc, useDoc } from '@/api/presales';
import { getApiErrorMessage } from '@/lib/api-error';
import type { PresalesDoc } from '@shared/api.interface';

import DocFormDialog from './DocFormDialog';
import { formatDateTime } from './format';

interface DetailSectionProps {
  title: string;
  children: ReactNode;
}

const DetailSection = ({ title, children }: DetailSectionProps) => (
  <section className="rounded-lg border border-border bg-card p-5">
    <h2 className="scale-rule text-sm font-medium text-foreground">{title}</h2>
    <div className="mt-3 text-sm leading-6 break-words text-foreground/85">
      {children}
    </div>
  </section>
);

const TextBlock = ({ value }: { value: string }) => (
  <p className="whitespace-pre-wrap break-words">{value}</p>
);

const DetailSkeleton = () => (
  <div className="space-y-6">
    <Skeleton className="h-8 w-24" />
    <div className="space-y-2 border-b border-border pb-5">
      <Skeleton className="h-7 w-1/2" />
      <Skeleton className="h-4 w-3/4" />
    </div>
    <div className="flex items-center gap-2">
      <Skeleton className="h-4 w-16 rounded-full" />
      <Skeleton className="h-4 w-12 rounded-full" />
      <Skeleton className="h-3 w-24" />
    </div>
    {[0, 1, 2].map((index: number) => (
      <div
        key={`detail-skeleton-${index}`}
        className="rounded-lg border border-border bg-card p-5"
      >
        <Skeleton className="h-4 w-20" />
        <div className="mt-3 space-y-2">
          <Skeleton className="h-3 w-full" />
          <Skeleton className="h-3 w-5/6" />
          <Skeleton className="h-3 w-2/3" />
        </div>
      </div>
    ))}
  </div>
);

const DocDetailPage = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { data: doc, isLoading, isError, error, refetch, isFetching } =
    useDoc(id);
  const deleteDoc = useDeleteDoc();
  const [formOpen, setFormOpen] = useState<boolean>(false);
  const [confirmOpen, setConfirmOpen] = useState<boolean>(false);

  const backButton = (
    <Button asChild variant="ghost" size="sm" className="-ml-2 w-fit">
      <Link to="/knowledge/docs">
        <ArrowLeft className="size-4" />
        返回资料库
      </Link>
    </Button>
  );

  const handleDelete = () => {
    if (!doc) return;
    deleteDoc.mutate(doc.id, {
      onSuccess: () => {
        setConfirmOpen(false);
        toast.success(`已删除资料「${doc.name}」`);
        navigate('/knowledge/docs');
      },
      onError: (deleteError: unknown) => {
        toast.error(getApiErrorMessage(deleteError, '删除失败，请稍后重试'));
      },
    });
  };

  if (isLoading) {
    return (
      <div className="space-y-6">
        {backButton}
        <DetailSkeleton />
      </div>
    );
  }

  if (isError) {
    return (
      <div className="space-y-6">
        {backButton}
        <Alert variant="destructive">
          <AlertCircle className="size-4" />
          <AlertTitle>资料加载失败</AlertTitle>
          <AlertDescription>
            <p>{getApiErrorMessage(error, '暂时无法获取这份资料，请稍后重试。')}</p>
            <Button
              variant="outline"
              size="sm"
              className="mt-1"
              onClick={() => void refetch()}
              disabled={isFetching}
            >
              <RotateCcw className="size-3.5" />
              {isFetching ? '重试中…' : '重试'}
            </Button>
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  if (!doc) {
    return (
      <div className="space-y-6">
        {backButton}
        <div className="rounded-lg border border-border bg-card">
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <BookOpenText className="size-6" />
              </EmptyMedia>
              <EmptyTitle>资料不存在或已删除</EmptyTitle>
              <EmptyDescription>
                这份资料可能已被移除，回到资料库选择其他产品。
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Button asChild>
                <Link to="/knowledge/docs">回到资料库</Link>
              </Button>
            </EmptyContent>
          </Empty>
        </div>
      </div>
    );
  }

  const currentDoc: PresalesDoc = doc;
  const tags: string[] = currentDoc.tags;
  const highlights: string[] = currentDoc.highlights;

  return (
    <div className="space-y-6">
      {backButton}

      <PageHeader
        title={currentDoc.name}
        description={currentDoc.summary ?? undefined}
        actions={
          <>
            <Button variant="outline" onClick={() => setFormOpen(true)}>
              <Pencil className="size-4" />
              编辑
            </Button>
            <Button
              variant="outline"
              className="text-destructive hover:text-destructive"
              onClick={() => setConfirmOpen(true)}
            >
              <Trash2 className="size-4" />
              删除
            </Button>
          </>
        }
      />

      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <DocCategoryBadge category={currentDoc.category} />
        <DocStatusBadge status={currentDoc.status} />
        {currentDoc.model ? (
          <span className="text-[11px]">
            型号{' '}
            <span className="tnum text-foreground">{currentDoc.model}</span>
          </span>
        ) : null}
      </div>

      {currentDoc.summary ? (
        <DetailSection title="简介">
          <TextBlock value={currentDoc.summary} />
        </DetailSection>
      ) : null}

      {highlights.length > 0 ? (
        <DetailSection title="核心能力">
          <ul className="space-y-2">
            {highlights.map((highlight: string, index: number) => (
              <li key={`highlight-${index}`} className="flex gap-2">
                <span className="mt-2 size-1.5 shrink-0 rounded-full bg-primary" />
                <span className="min-w-0 break-words">{highlight}</span>
              </li>
            ))}
          </ul>
        </DetailSection>
      ) : null}

      {currentDoc.specs ? (
        <DetailSection title="技术参数">
          <div className="rounded-md bg-muted/60 p-4">
            <p className="tnum text-[13px] leading-6 whitespace-pre-wrap break-words text-foreground/85">
              {currentDoc.specs}
            </p>
          </div>
        </DetailSection>
      ) : null}

      {currentDoc.scenarios ? (
        <DetailSection title="应用场景">
          <TextBlock value={currentDoc.scenarios} />
        </DetailSection>
      ) : null}

      {currentDoc.faq ? (
        <DetailSection title="常见问题">
          <TextBlock value={currentDoc.faq} />
        </DetailSection>
      ) : null}

      {tags.length > 0 ? (
        <DetailSection title="标签">
          <ul className="flex flex-wrap gap-1.5">
            {tags.map((tag: string, index: number) => (
              <li
                key={`tag-${index}`}
                className="max-w-full truncate rounded-full bg-accent px-2.5 py-0.5 text-[11px] text-accent-foreground"
              >
                {tag}
              </li>
            ))}
          </ul>
        </DetailSection>
      ) : null}

      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-border pt-4 text-xs text-muted-foreground">
        <span>
          更新于{' '}
          <span className="tnum text-foreground/80">
            {formatDateTime(currentDoc.updatedAt)}
          </span>
        </span>
        <span>
          创建于{' '}
          <span className="tnum text-foreground/80">
            {formatDateTime(currentDoc.createdAt)}
          </span>
        </span>
        {currentDoc.createdBy ? (
          <span className="flex items-center gap-2">
            创建人
            <UserDisplay value={[currentDoc.createdBy]} size="small" />
          </span>
        ) : null}
      </div>

      <DocFormDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        doc={currentDoc}
      />

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>删除这份资料？</AlertDialogTitle>
            <AlertDialogDescription>
              将删除「{currentDoc.name}」。删除后引用该资料的记录将不再显示其名称，此操作无法撤销。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteDoc.isPending}>
              取消
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={deleteDoc.isPending}
              className="border-destructive-border bg-destructive text-destructive-foreground"
              onClick={(event) => {
                event.preventDefault();
                handleDelete();
              }}
            >
              {deleteDoc.isPending ? '删除中…' : '确认删除'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default DocDetailPage;
