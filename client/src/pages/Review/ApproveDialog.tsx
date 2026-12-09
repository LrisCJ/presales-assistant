import { useEffect, useState } from 'react';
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
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { useApproveLinkCandidate } from '@/api/presales';
import { getApiErrorMessage } from '@/lib/api-error';
import {
  DOC_CATEGORIES,
  DOC_CATEGORY_LABELS,
  isDocCategory,
} from '@shared/api.interface';
import type { DocCategory, LinkCandidate } from '@shared/api.interface';

interface ApproveDialogProps {
  candidate: LinkCandidate | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const ApproveDialog: FC<ApproveDialogProps> = ({
  candidate,
  open,
  onOpenChange,
}: ApproveDialogProps) => {
  const approve = useApproveLinkCandidate();
  const [name, setName] = useState('');
  const [model, setModel] = useState('');
  const [category, setCategory] = useState<DocCategory>('other');
  const [inProductLine, setInProductLine] = useState(true);

  useEffect(() => {
    if (!open || !candidate) return;
    setName(candidate.productName?.trim() || candidate.pageTitle?.trim() || '');
    setModel(candidate.sku?.trim() ?? '');
    setCategory('other');
    setInProductLine(true);
  }, [open, candidate]);

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    if (!candidate) return;

    const trimmedName: string = name.trim();
    const trimmedModel: string = model.trim();
    const docName: string =
      trimmedName ||
      candidate.productName?.trim() ||
      candidate.pageTitle?.trim() ||
      '未命名产品';

    approve.mutate(
      {
        id: candidate.id,
        body: {
          name: trimmedName || undefined,
          model: trimmedModel || undefined,
          category,
          inProductLine,
        },
      },
      {
        onSuccess: () => {
          toast.success(`已通过审核并写入资料库：${docName}`);
          onOpenChange(false);
        },
        onError: (error: unknown) => {
          toast.error(getApiErrorMessage(error, '审核失败，请稍后重试'));
        },
      },
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle>通过并入库</DialogTitle>
          <DialogDescription>
            确认后会按下面的名称、型号与分类新建一条资料，写入技术资料库并可直接用于问答。
          </DialogDescription>
        </DialogHeader>

        <form className="space-y-4" onSubmit={handleSubmit}>
          <div className="space-y-1.5">
            <Label htmlFor="candidate-name">资料名称</Label>
            <Input
              id="candidate-name"
              value={name}
              onChange={(event: React.ChangeEvent<HTMLInputElement>) =>
                setName(event.target.value)
              }
              placeholder="默认使用商详页抓到的产品名"
            />
            <p className="text-[11px] leading-4 text-muted-foreground">
              留空时使用商详页抓到的产品名。
            </p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="candidate-model">型号</Label>
            <Input
              id="candidate-model"
              value={model}
              onChange={(event: React.ChangeEvent<HTMLInputElement>) =>
                setModel(event.target.value)
              }
              placeholder="如未匹配到型号，可在这里补上"
              className="tnum"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="candidate-category">资料分类</Label>
            <Select
              value={category}
              onValueChange={(value: string) => {
                if (!isDocCategory(value)) return;
                setCategory(value);
              }}
            >
              <SelectTrigger id="candidate-category" className="w-full">
                <SelectValue placeholder="选择资料分类" />
              </SelectTrigger>
              <SelectContent>
                {DOC_CATEGORIES.map((item: DocCategory) => (
                  <SelectItem key={item} value={item}>
                    {DOC_CATEGORY_LABELS[item]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex items-center justify-between gap-3 rounded-md border border-border bg-muted/30 p-3">
            <div className="min-w-0 space-y-1">
              <Label htmlFor="candidate-in-product-line">
                属于本团队产品线
              </Label>
              <p className="text-[11px] leading-4 text-muted-foreground">
                非本产品线的资料只用于说明，不参与推荐与报价。
              </p>
            </div>
            <Switch
              id="candidate-in-product-line"
              checked={inProductLine}
              onCheckedChange={setInProductLine}
            />
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={approve.isPending}
              onClick={() => onOpenChange(false)}
            >
              取消
            </Button>
            <Button type="submit" disabled={approve.isPending}>
              {approve.isPending ? '写入中…' : '通过并入库'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};

export default ApproveDialog;
