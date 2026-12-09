import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Pencil, Trash2 } from 'lucide-react';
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
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  DocCategoryBadge,
  DocStatusBadge,
} from '@/components/presales/badges';
import { useDeleteDoc } from '@/api/presales';
import { getApiErrorMessage } from '@/lib/api-error';
import type { PresalesDoc } from '@shared/api.interface';

import { formatDateTime } from './format';

const MAX_VISIBLE_HIGHLIGHTS = 4;

interface DocCardProps {
  doc: PresalesDoc;
  onEdit: (doc: PresalesDoc) => void;
}

const DocCard = ({ doc, onEdit }: DocCardProps) => {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const deleteDoc = useDeleteDoc();

  const visibleHighlights: string[] = doc.highlights.slice(
    0,
    MAX_VISIBLE_HIGHLIGHTS,
  );
  const restHighlightCount = doc.highlights.length - visibleHighlights.length;

  const handleDelete = () => {
    deleteDoc.mutate(doc.id, {
      onSuccess: () => {
        setConfirmOpen(false);
        toast.success(`已删除资料「${doc.name}」`);
      },
      onError: (error: unknown) => {
        toast.error(getApiErrorMessage(error, '删除失败，请稍后重试'));
      },
    });
  };

  return (
    <div className="rise flex flex-col rounded-lg border border-border bg-card transition-colors duration-200 hover:border-primary hover:bg-accent/40">
      <Link
        to={`/docs/${doc.id}`}
        aria-label={`查看资料 ${doc.name}`}
        className="flex flex-1 flex-col gap-3 rounded-t-lg p-5 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        <div className="flex flex-wrap items-center gap-2">
          <DocCategoryBadge category={doc.category} />
          <DocStatusBadge status={doc.status} />
          {doc.inProductLine ? null : (
            <Badge variant="outline" className="text-[11px] font-normal">
              非本产品线
            </Badge>
          )}
          {doc.model ? (
            <span className="tnum text-[11px] text-muted-foreground">
              {doc.model}
            </span>
          ) : null}
        </div>

        <div className="min-w-0 space-y-1.5">
          <h3 className="truncate text-[15px] font-medium text-foreground">
            {doc.name}
          </h3>
          {doc.summary ? (
            <p className="line-clamp-2 text-xs leading-5 break-words text-muted-foreground">
              {doc.summary}
            </p>
          ) : (
            <p className="text-xs text-muted-foreground/70">暂未填写简介</p>
          )}
        </div>

        {visibleHighlights.length > 0 ? (
          <ul className="flex flex-wrap gap-1.5">
            {visibleHighlights.map((highlight: string, index: number) => (
              <li
                key={`${doc.id}-highlight-${index}`}
                className="max-w-full truncate rounded-full bg-accent px-2 py-0.5 text-[11px] text-accent-foreground"
              >
                {highlight}
              </li>
            ))}
            {restHighlightCount > 0 ? (
              <li className="tnum rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">
                +{restHighlightCount}
              </li>
            ) : null}
          </ul>
        ) : null}
      </Link>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-5 py-2.5">
        <span className="tnum text-[11px] text-muted-foreground">
          更新于 {formatDateTime(doc.updatedAt)}
        </span>
        <div className="flex items-center gap-1">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => onEdit(doc)}
            aria-label={`编辑资料 ${doc.name}`}
          >
            <Pencil className="size-3.5" />
            编辑
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="text-muted-foreground hover:text-destructive"
            onClick={() => setConfirmOpen(true)}
            aria-label={`删除资料 ${doc.name}`}
          >
            <Trash2 className="size-3.5" />
            删除
          </Button>
        </div>
      </div>

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>删除这份资料？</AlertDialogTitle>
            <AlertDialogDescription>
              将删除「{doc.name}」。删除后引用该资料的记录将不再显示其名称，此操作无法撤销。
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

export default DocCard;
