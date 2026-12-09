import type { FC } from 'react';
import { toast } from 'sonner';

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { useRejectLinkCandidate } from '@/api/presales';
import { getApiErrorMessage } from '@/lib/api-error';
import type { LinkCandidate } from '@shared/api.interface';

interface RejectDialogProps {
  candidate: LinkCandidate | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const RejectDialog: FC<RejectDialogProps> = ({
  candidate,
  open,
  onOpenChange,
}: RejectDialogProps) => {
  const reject = useRejectLinkCandidate();

  const displayName: string =
    candidate?.productName?.trim() ||
    candidate?.pageTitle?.trim() ||
    '这条候选';

  const handleConfirm = (): void => {
    if (!candidate) return;
    reject.mutate(candidate.id, {
      onSuccess: () => {
        toast.success(`已驳回：${displayName}`);
        onOpenChange(false);
      },
      onError: (error: unknown) => {
        toast.error(getApiErrorMessage(error, '驳回失败，请稍后重试'));
      },
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>驳回这条候选？</DialogTitle>
          <DialogDescription>
            驳回后「{displayName}
            」的状态变为「已驳回」，不会写入技术资料库。如果以后需要补齐资料，可以到资料库手动新建。
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            disabled={reject.isPending}
            onClick={() => onOpenChange(false)}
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

export default RejectDialog;
