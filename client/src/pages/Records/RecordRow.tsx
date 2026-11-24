import { useState } from 'react';
import { Link } from 'react-router-dom';
import dayjs from 'dayjs';
import { Building2, Trash2 } from 'lucide-react';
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
import { Spinner } from '@/components/ui/spinner';
import { UserDisplay } from '@/components/business-ui/user-display';
import { RecordTypeBadge } from '@/components/presales/badges';
import { useDeleteRecord } from '@/api/presales';
import { getApiErrorMessage } from '@/lib/api-error';
import { PRESALES_RECORD_TYPE_LABELS } from '@shared/api.interface';
import type { PresalesRecordSummary } from '@shared/api.interface';

export interface RecordRowProps {
  record: PresalesRecordSummary;
  onDeleted?: () => void;
}

const formatDateTime = (value: string): string =>
  dayjs(value).format('YYYY-MM-DD HH:mm');

const RecordRow = ({ record, onDeleted }: RecordRowProps) => {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const deleteRecord = useDeleteRecord();

  const handleConfirm = (): void => {
    deleteRecord.mutate(record.id, {
      onSuccess: () => {
        setConfirmOpen(false);
        toast.success('记录已删除');
        onDeleted?.();
      },
      onError: (mutationError: unknown) => {
        toast.error(
          getApiErrorMessage(mutationError, '删除记录失败，请稍后重试'),
        );
      },
    });
  };

  return (
    <li className="flex items-start gap-3 px-5 py-4 transition-colors duration-200 hover:bg-muted/50">
      <div className="min-w-0 flex-1 space-y-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <RecordTypeBadge type={record.type} />
          <Link
            to={`/records/${record.id}`}
            className="min-w-0 text-sm font-medium break-words text-foreground underline-offset-4 hover:text-primary hover:underline"
          >
            {record.title}
          </Link>
        </div>
        <p className="line-clamp-2 text-xs leading-6 break-words text-muted-foreground">
          {record.preview}
        </p>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[11px] text-muted-foreground">
          <span className="inline-flex min-w-0 items-center gap-1">
            <Building2 className="size-3.5 shrink-0" />
            <span className="truncate">{record.customer ?? '未填写客户'}</span>
          </span>
          <span className="inline-flex min-w-0 items-center gap-1">
            {record.createdBy ? (
              <UserDisplay value={[record.createdBy]} size="small" />
            ) : (
              <span>未记录创建人</span>
            )}
          </span>
          <span className="tnum">{formatDateTime(record.createdAt)}</span>
        </div>
      </div>

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            aria-label={`删除记录：${record.title}`}
            className="shrink-0 text-muted-foreground hover:text-destructive"
          >
            <Trash2 className="size-4" />
          </Button>
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>删除这条记录？</AlertDialogTitle>
            <AlertDialogDescription>
              这条{PRESALES_RECORD_TYPE_LABELS[record.type]}
              记录会从团队记录中移除，删除后无法恢复。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteRecord.isPending}>
              取消
            </AlertDialogCancel>
            <Button
              variant="destructive"
              onClick={handleConfirm}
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
    </li>
  );
};

export default RecordRow;
