import { useState } from 'react';
import { Link } from 'react-router-dom';
import { FolderPlus, RefreshCw, TriangleAlert } from 'lucide-react';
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
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Skeleton } from '@/components/ui/skeleton';
import { useAddProjectItems, useCustomProjects } from '@/api/custom';
import { getApiErrorMessage } from '@/lib/api-error';
import { cn } from '@/lib/utils';
import {
  CUSTOM_PROJECT_STATUS_LABELS,
  type CreateCustomProjectItemRequest,
  type CustomProduct,
  type CustomProject,
  type CustomProjectSummary,
} from '@shared/api.interface';

interface QueryAddToProjectDialogProps {
  /** 本次要加入的产品，单卡与多选都走这一个入口 */
  products: CustomProduct[];
  onClose: () => void;
}

const PRODUCT_NAME_PREVIEW_LIMIT: number = 5;

const QueryAddToProjectDialog = ({
  products,
  onClose,
}: QueryAddToProjectDialogProps) => {
  const projects = useCustomProjects({ limit: 100 });
  const addItems = useAddProjectItems();
  const [selectedId, setSelectedId] = useState<string>('');

  const projectList: CustomProjectSummary[] = projects.data?.items ?? [];
  const isEmpty: boolean = !projects.isLoading && projectList.length === 0;
  const previewProducts: CustomProduct[] = products.slice(
    0,
    PRODUCT_NAME_PREVIEW_LIMIT,
  );
  const hasMoreProducts: boolean = products.length > previewProducts.length;

  const handleConfirm = (): void => {
    if (!selectedId || products.length === 0) return;
    addItems.mutate(
      {
        projectId: selectedId,
        items: products.map(
          (product: CustomProduct): CreateCustomProjectItemRequest => ({
            itemKind: 'product',
            sku: product.sku,
            productName: product.productName,
          }),
        ),
      },
      {
        onSuccess: (project: CustomProject) => {
          toast.success(
            `已加入「${project.title}」，本次 ${products.length} 个产品，项目共 ${project.items.length} 个条目`,
          );
          onClose();
        },
        onError: (error: unknown) => {
          toast.error(getApiErrorMessage(error, '加入项目失败，请稍后重试'));
        },
      },
    );
  };

  return (
    <Dialog
      open
      onOpenChange={(open: boolean) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>加入定制项目</DialogTitle>
          <DialogDescription>
            把选中的 <span className="tnum text-foreground">{products.length}</span>{' '}
            个产品加进同一个项目，后续在项目里补配件与定制说明。
          </DialogDescription>
        </DialogHeader>

        <div className="rounded-md border border-border bg-accent/40 p-3">
          <ul className="space-y-1">
            {previewProducts.map((product: CustomProduct) => (
              <li
                key={product.sku}
                className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5"
              >
                <span className="break-words text-sm text-foreground">
                  {product.productName}
                </span>
                <span className="tnum text-xs text-muted-foreground">
                  SKU {product.sku}
                </span>
              </li>
            ))}
          </ul>
          {hasMoreProducts ? (
            <p className="mt-1 text-xs text-muted-foreground">
              等 <span className="tnum">{products.length}</span> 个
            </p>
          ) : null}
        </div>

        {projects.isLoading ? (
          <div className="space-y-2">
            {Array.from({ length: 3 }).map((_: unknown, index: number) => (
              <Skeleton
                key={`project-skeleton-${index}`}
                className="h-16 w-full"
              />
            ))}
          </div>
        ) : projects.isError ? (
          <div className="space-y-3 rounded-md border border-border p-4">
            <div className="flex items-start gap-2">
              <TriangleAlert
                className="mt-0.5 size-4 shrink-0 text-destructive"
                strokeWidth={1.75}
              />
              <p className="text-xs leading-relaxed text-muted-foreground">
                {getApiErrorMessage(
                  projects.error,
                  '项目列表加载失败，请稍后重试',
                )}
              </p>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                void projects.refetch();
              }}
              disabled={projects.isFetching}
            >
              <RefreshCw
                className={projects.isFetching ? 'animate-spin' : ''}
                strokeWidth={1.75}
              />
              重试
            </Button>
          </div>
        ) : isEmpty ? (
          <div className="rounded-md border border-dashed border-border p-5 text-center">
            <FolderPlus
              className="mx-auto size-5 text-muted-foreground"
              strokeWidth={1.75}
            />
            <p className="mt-2 text-sm font-medium text-foreground">
              还没有定制项目
            </p>
            <p className="mx-auto mt-1 max-w-sm text-xs leading-relaxed text-muted-foreground">
              项目用来归档某个客户的型号与外设组合。先去「定制项目」新建一个，再回来把产品加进去。
            </p>
            <Button
              variant="outline"
              size="sm"
              className="mt-3"
              asChild
            >
              <Link to="/custom/projects" onClick={onClose}>
                去定制项目新建
              </Link>
            </Button>
          </div>
        ) : (
          <RadioGroup
            value={selectedId}
            onValueChange={setSelectedId}
            aria-label="选择定制项目"
            className="gap-2"
          >
            {projectList.map((project: CustomProjectSummary) => (
              <div
                key={project.id}
                className={cn(
                  'flex items-start gap-3 rounded-md border p-3 transition-colors duration-200',
                  selectedId === project.id
                    ? 'border-primary bg-accent'
                    : 'border-border hover:border-primary/60',
                )}
              >
                <RadioGroupItem
                  value={project.id}
                  id={`query-project-${project.id}`}
                  className="mt-0.5"
                />
                <Label
                  htmlFor={`query-project-${project.id}`}
                  className="min-w-0 flex-1 cursor-pointer flex-col items-start gap-1"
                >
                  <span className="block w-full truncate text-sm font-medium text-foreground">
                    {project.title}
                  </span>
                  <span className="block w-full text-xs font-normal text-muted-foreground">
                    {project.customer ?? '未填客户'} ·{' '}
                    {CUSTOM_PROJECT_STATUS_LABELS[project.status]} ·{' '}
                    <span className="tnum">{project.itemCount}</span> 个条目
                  </span>
                </Label>
              </div>
            ))}
          </RadioGroup>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            取消
          </Button>
          <Button
            onClick={handleConfirm}
            disabled={!selectedId || addItems.isPending || products.length === 0}
          >
            {addItems.isPending ? '正在加入' : '确认加入'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default QueryAddToProjectDialog;
