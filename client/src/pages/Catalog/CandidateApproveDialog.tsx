import { useEffect } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, type SubmitHandler } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { useApproveCatalogCandidate } from '@/api/catalog';
import { getApiErrorMessage } from '@/lib/api-error';
import type { CatalogCandidate } from '@shared/api.interface';
import { CATALOG_CANDIDATE_SOURCE_LABELS } from '@shared/api.interface';

const approveSchema = z.object({
  sku: z.string().trim().min(1, '入库需要填写 SKU'),
  productName: z.string().trim().min(1, '产品名称不能为空'),
});

type ApproveValues = z.input<typeof approveSchema>;

interface CandidateApproveDialogProps {
  candidate: CatalogCandidate | null;
  onClose: () => void;
}

const CandidateApproveDialog = ({
  candidate,
  onClose,
}: CandidateApproveDialogProps) => {
  const approve = useApproveCatalogCandidate();
  const form = useForm<ApproveValues>({
    resolver: zodResolver(approveSchema),
    defaultValues: { sku: '', productName: '' },
  });

  useEffect(() => {
    if (!candidate) return;
    form.reset({
      sku: candidate.sku ?? '',
      productName: candidate.productName ?? candidate.model,
    });
  }, [candidate, form]);

  const handleSubmit: SubmitHandler<ApproveValues> = (data) => {
    if (!candidate) return;
    approve.mutate(
      {
        id: candidate.id,
        body: {
          sku: data.sku.trim(),
          productName: data.productName.trim(),
        },
      },
      {
        onSuccess: (saved: CatalogCandidate) => {
          toast.success(
            `已入库：${saved.productName ?? saved.model}（SKU ${saved.sku ?? ''}）`,
          );
          onClose();
        },
        onError: (error: unknown) => {
          toast.error(getApiErrorMessage(error, '入库失败，请稍后重试'));
        },
      },
    );
  };

  return (
    <Dialog
      open={Boolean(candidate)}
      onOpenChange={(open: boolean) => {
        if (!open) onClose();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>确认入库</DialogTitle>
          <DialogDescription>
            {candidate
              ? `来源：${CATALOG_CANDIDATE_SOURCE_LABELS[candidate.source]}，型号 ${candidate.model}。确认后写入 SKU 产品目录，可在 SKU 产品页查看。`
              : ''}
          </DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form
            noValidate
            onSubmit={form.handleSubmit(handleSubmit)}
            className="space-y-4"
          >
            <FormField
              control={form.control}
              name="sku"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>
                    SKU{' '}
                    <span aria-hidden="true" className="text-destructive">
                      *
                    </span>
                  </FormLabel>
                  <FormControl>
                    <Input placeholder="如 110110145" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="productName"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>
                    产品名称{' '}
                    <span aria-hidden="true" className="text-destructive">
                      *
                    </span>
                  </FormLabel>
                  <FormControl>
                    <Input placeholder="销售与商详页使用的产品名" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <DialogFooter>
              <Button type="button" variant="outline" onClick={onClose}>
                取消
              </Button>
              <Button type="submit" disabled={approve.isPending}>
                {approve.isPending ? '入库中' : '确认入库'}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
};

export default CandidateApproveDialog;
