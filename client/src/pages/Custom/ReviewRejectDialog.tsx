import { useState } from 'react';
import type { FC } from 'react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { useRejectCandidate } from '@/api/custom';
import { getApiErrorMessage } from '@/lib/api-error';
import type { CustomAccessoryCandidate } from '@shared/api.interface';

interface ReviewRejectDialogProps {
  candidate: CustomAccessoryCandidate | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const ReviewRejectDialog: FC<ReviewRejectDialogProps> = ({
  candidate,
  open,
  onOpenChange,
}) => {
  const [note, setNote] = useState<string>('');
  const reject = useRejectCandidate();

  const sourceTitle: string = candidate?.sourceTitle?.trim() || '这条候选';

  const handleOpenChange = (next: boolean): void => {
    if (!next) setNote('');
    onOpenChange(next);
  };

  const handleConfirm = (): void => {
    if (!candidate) return;
    const trimmed: string = note.trim();
    reject.mutate(
      { id: candidate.id, note: trimmed.length > 0 ? trimmed : undefined },
      {
        onSuccess: () => {
          toast.success(`已驳回：${sourceTitle}`);
          handleOpenChange(false);
        },
        onError: (error: unknown) => {
          toast.error(getApiErrorMessage(error, '驳回失败，请稍后重试'));
        },
      },
    );
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>驳回这条候选？</DialogTitle>
          <DialogDescription>
            驳回后「{sourceTitle}」的状态变为「已驳回」，抽取出的条目不会写入配件目录。可以记录驳回原因，方便后续复核。
          </DialogDescription>
        </DialogHeader>
        <Textarea
          value={note}
          aria-label="驳回原因"
          placeholder="驳回原因（可选），例如：该模块只支持工业级机型"
          className="min-h-20"
          onChange={(event: React.ChangeEvent<HTMLTextAreaElement>) =>
            setNote(event.target.value)
          }
        />
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            disabled={reject.isPending}
            onClick={() => handleOpenChange(false)}
          >
            取消
          </Button>
          <Button
            type="button"
            variant="destructive"
            disabled={reject.isPending}
            onClick={handleConfirm}
          >
            {reject.isPending ? '驳回中…' : '确认驳回'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default ReviewRejectDialog;
