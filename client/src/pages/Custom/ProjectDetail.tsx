import { useEffect, useMemo, useRef, useState } from 'react';
import type { FC } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { Package, Plus, RotateCcw, Trash2, TriangleAlert } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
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
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import {
  useAddProjectItems,
  useCustomProject,
  useDeleteProject,
  useRemoveProjectItem,
  useUpdateProject,
} from '@/api/custom';
import { getApiErrorMessage } from '@/lib/api-error';
import {
  CUSTOM_PROJECT_ITEM_KINDS,
  CUSTOM_PROJECT_ITEM_KIND_LABELS,
  CUSTOM_PROJECT_STATUSES,
  CUSTOM_PROJECT_STATUS_LABELS,
  isCustomProjectItemKind,
  isCustomProjectStatus,
} from '@shared/api.interface';
import type {
  CreateCustomProjectItemRequest,
  CustomProject,
  CustomProjectItem,
  CustomProjectItemKind,
  UpdateCustomProjectRequest,
} from '@shared/api.interface';

import ProjectStatusBadge from './ProjectStatusBadge';
import {
  parseTags,
  projectFormSchema,
  type ProjectFormValues,
} from './ProjectFormSchema';

const toFormValues = (project: CustomProject): ProjectFormValues => ({
  title: project.title,
  customer: project.customer ?? '',
  requirement: project.requirement,
  tags: project.tags.join('，'),
  status: project.status,
  note: project.note ?? '',
});

const RequiredMark = () => (
  <span aria-hidden="true" className="text-destructive">
    *
  </span>
);

const SectionTitle: FC<{ children: string; count?: number }> = ({
  children,
  count,
}) => (
  <div className="flex items-center gap-2">
    <h3 className="scale-rule text-sm font-semibold text-foreground">
      {children}
    </h3>
    {typeof count === 'number' ? (
      <span className="tnum text-[11px] text-muted-foreground">
        {count} 条
      </span>
    ) : null}
  </div>
);

const DetailSkeleton = () => (
  <div className="space-y-6 rounded-lg border border-border bg-card p-5">
    <div className="space-y-2">
      <Skeleton className="h-5 w-1/3" />
      <Skeleton className="h-3 w-1/4" />
    </div>
    <div className="space-y-2">
      <Skeleton className="h-3 w-full" />
      <Skeleton className="h-3 w-5/6" />
      <Skeleton className="h-3 w-2/3" />
    </div>
    <div className="space-y-3">
      <Skeleton className="h-4 w-24" />
      <Skeleton className="h-12 w-full" />
      <Skeleton className="h-12 w-full" />
    </div>
  </div>
);

interface ProjectDetailProps {
  projectId: string;
  onDeleted: () => void;
}

const ProjectDetail: FC<ProjectDetailProps> = ({ projectId, onDeleted }) => {
  const detailQuery = useCustomProject(projectId);
  const updateProject = useUpdateProject();
  const addItems = useAddProjectItems();
  const removeItem = useRemoveProjectItem();
  const deleteProject = useDeleteProject();

  const project: CustomProject | undefined = detailQuery.data;
  const form = useForm<ProjectFormValues>({
    resolver: zodResolver(projectFormSchema),
    defaultValues: {
      title: '',
      customer: '',
      requirement: '',
      tags: '',
      status: 'evaluating',
      note: '',
    },
  });

  const [confirmOpen, setConfirmOpen] = useState<boolean>(false);
  const [itemKind, setItemKind] = useState<CustomProjectItemKind>('product');
  const [itemName, setItemName] = useState<string>('');
  const [itemSku, setItemSku] = useState<string>('');
  const [itemQuantity, setItemQuantity] = useState<string>('1');
  const [itemNote, setItemNote] = useState<string>('');
  const [itemError, setItemError] = useState<string>('');

  const loadedProjectId = useRef<string>('');

  useEffect(() => {
    if (!project) return;
    if (loadedProjectId.current !== project.id || !form.formState.isDirty) {
      form.reset(toFormValues(project));
      loadedProjectId.current = project.id;
    }
  }, [project, form]);

  const groupedItems = useMemo(
    () => ({
      product: (project?.items ?? []).filter(
        (item: CustomProjectItem) => item.itemKind === 'product',
      ),
      accessory: (project?.items ?? []).filter(
        (item: CustomProjectItem) => item.itemKind === 'accessory',
      ),
    }),
    [project],
  );

  const handleSave = form.handleSubmit(async (data: ProjectFormValues) => {
    if (!project) return;
    const patch: UpdateCustomProjectRequest = {
      title: data.title.trim(),
      requirement: data.requirement.trim(),
      customer: data.customer.trim(),
      tags: parseTags(data.tags),
      status: isCustomProjectStatus(data.status) ? data.status : project.status,
      note: data.note.trim(),
    };

    try {
      await updateProject.mutateAsync({ id: project.id, patch });
      toast.success('项目已保存');
    } catch (error: unknown) {
      toast.error(getApiErrorMessage(error, '保存失败，请稍后重试'));
    }
  });

  const handleAddItem = async () => {
    if (!project) return;
    const name = itemName.trim();
    if (!name) {
      setItemError('请填写条目名称');
      return;
    }
    const quantity = Number(itemQuantity);
    const body: CreateCustomProjectItemRequest = {
      itemKind,
      productName: name,
      sku: itemSku.trim() || undefined,
      quantity: Number.isFinite(quantity) && quantity > 0 ? quantity : undefined,
      note: itemNote.trim() || undefined,
    };

    try {
      await addItems.mutateAsync({ projectId: project.id, items: [body] });
      setItemError('');
      setItemName('');
      setItemSku('');
      setItemQuantity('1');
      setItemNote('');
      toast.success('条目已添加');
    } catch (error: unknown) {
      toast.error(getApiErrorMessage(error, '添加条目失败，请稍后重试'));
    }
  };

  const handleRemoveItem = (item: CustomProjectItem) => {
    if (!project) return;
    removeItem.mutate(
      { projectId: project.id, itemId: item.id },
      {
        onSuccess: () => toast.success(`已移除「${item.productName}」`),
        onError: (error: unknown) =>
          toast.error(getApiErrorMessage(error, '移除条目失败，请稍后重试')),
      },
    );
  };

  const handleDelete = () => {
    if (!project) return;
    deleteProject.mutate(project.id, {
      onSuccess: () => {
        setConfirmOpen(false);
        toast.success(`已删除项目「${project.title}」`);
        onDeleted();
      },
      onError: (error: unknown) => {
        toast.error(getApiErrorMessage(error, '删除项目失败，请稍后重试'));
      },
    });
  };

  if (detailQuery.isLoading) return <DetailSkeleton />;

  if (detailQuery.isError) {
    return (
      <Alert variant="destructive">
        <TriangleAlert className="size-4" />
        <AlertTitle>项目加载失败</AlertTitle>
        <AlertDescription>
          <p>
            {getApiErrorMessage(
              detailQuery.error,
              '项目加载失败，请稍后重试',
            )}
          </p>
          <Button
            variant="outline"
            size="sm"
            className="mt-1"
            disabled={detailQuery.isFetching}
            onClick={() => void detailQuery.refetch()}
          >
            <RotateCcw className="size-3.5" />
            {detailQuery.isFetching ? '重试中…' : '重试'}
          </Button>
        </AlertDescription>
      </Alert>
    );
  }

  if (!project) {
    return (
      <div className="rounded-lg border border-dashed border-border bg-card p-8 text-center">
        <Package className="mx-auto size-6 text-muted-foreground" strokeWidth={1.75} />
        <p className="mt-3 text-sm font-medium text-foreground">项目不存在</p>
        <p className="mt-1 text-xs text-muted-foreground">
          该项目可能已被删除，请从左侧重新选择。
        </p>
      </div>
    );
  }

  const isSaving = updateProject.isPending;

  const renderItemGroup = (
    kind: CustomProjectItemKind,
    items: CustomProjectItem[],
  ) => (
    <div className="space-y-2">
      <SectionTitle count={items.length}>
        {`${CUSTOM_PROJECT_ITEM_KIND_LABELS[kind]}条目`}
      </SectionTitle>
      {items.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          还没有{CUSTOM_PROJECT_ITEM_KIND_LABELS[kind]}条目。
        </p>
      ) : (
        <ul className="space-y-2">
          {items.map((item: CustomProjectItem) => {
            const removing =
              removeItem.isPending &&
              removeItem.variables?.itemId === item.id;
            return (
              <li
                key={item.id}
                className="flex flex-wrap items-start justify-between gap-2 rounded-md border border-border px-3 py-2.5"
              >
                <div className="min-w-0 space-y-0.5">
                  <p className="text-sm font-medium break-words text-foreground">
                    {item.productName}
                  </p>
                  <p className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-muted-foreground">
                    {item.sku ? (
                      <span className="tnum">SKU {item.sku}</span>
                    ) : null}
                    <span className="tnum">数量 {item.quantity}</span>
                    {item.note ? (
                      <span className="break-words">{item.note}</span>
                    ) : null}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="text-muted-foreground hover:text-destructive"
                  aria-label={`移除条目 ${item.productName}`}
                  disabled={removing}
                  onClick={() => handleRemoveItem(item)}
                >
                  <Trash2 className="size-3.5" />
                  {removing ? '移除中…' : '移除'}
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );

  return (
    <div className="rise space-y-6 rounded-lg border border-border bg-card p-5">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <ProjectStatusBadge status={project.status} />
            <span className="tnum text-[11px] text-muted-foreground">
              {project.items.length} 个条目
            </span>
          </div>
          <h2 className="text-lg font-medium break-words text-foreground">
            {project.title}
          </h2>
          <p className="text-xs text-muted-foreground">
            {project.customer ? project.customer : '未填写客户'}
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="text-muted-foreground hover:text-destructive"
          onClick={() => setConfirmOpen(true)}
        >
          <Trash2 className="size-3.5" />
          删除项目
        </Button>
      </div>

      <Form {...form}>
        <form onSubmit={handleSave} className="space-y-6">
          <div className="space-y-3">
            <SectionTitle>项目信息</SectionTitle>
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField
                control={form.control}
                name="title"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>
                      项目标题 <RequiredMark />
                    </FormLabel>
                    <FormControl>
                      <Input maxLength={120} {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="customer"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>客户</FormLabel>
                    <FormControl>
                      <Input maxLength={120} {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            <FormField
              control={form.control}
              name="requirement"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>
                    客户需求 <RequiredMark />
                  </FormLabel>
                  <FormControl>
                    <Textarea rows={3} maxLength={2000} {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <div className="grid gap-4 sm:grid-cols-2">
              <FormField
                control={form.control}
                name="status"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>项目状态</FormLabel>
                    <Select value={field.value} onValueChange={field.onChange}>
                      <FormControl>
                        <SelectTrigger className="w-full">
                          <SelectValue placeholder="请选择状态" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {CUSTOM_PROJECT_STATUSES.map((status) => (
                          <SelectItem key={status} value={status}>
                            {CUSTOM_PROJECT_STATUS_LABELS[status]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="tags"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>标签</FormLabel>
                    <FormControl>
                      <Input
                        placeholder="多个标签用逗号分隔"
                        maxLength={200}
                        {...field}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            <FormField
              control={form.control}
              name="note"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>定制说明</FormLabel>
                  <FormControl>
                    <Textarea
                      placeholder="客户特殊要求、后续可能复用的改动点"
                      rows={3}
                      maxLength={2000}
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <div className="flex justify-end">
              <Button type="submit" disabled={isSaving}>
                {isSaving ? '保存中…' : '保存项目'}
              </Button>
            </div>
          </div>
        </form>
      </Form>

      <div className="space-y-4 border-t border-border pt-4">
        {renderItemGroup('product', groupedItems.product)}
        {renderItemGroup('accessory', groupedItems.accessory)}
      </div>

      <div className="space-y-3 rounded-md border border-border bg-secondary/40 p-4">
        <SectionTitle>添加条目</SectionTitle>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="project-item-kind">条目类型</Label>
            <Select
              value={itemKind}
              onValueChange={(value: string) =>
                setItemKind(
                  isCustomProjectItemKind(value) ? value : 'product',
                )
              }
            >
              <SelectTrigger id="project-item-kind" className="w-full">
                <SelectValue placeholder="请选择条目类型" />
              </SelectTrigger>
              <SelectContent>
                {CUSTOM_PROJECT_ITEM_KINDS.map((kind) => (
                  <SelectItem key={kind} value={kind}>
                    {CUSTOM_PROJECT_ITEM_KIND_LABELS[kind]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="project-item-name">
              名称 <RequiredMark />
            </Label>
            <Input
              id="project-item-name"
              placeholder="例如：reComputer J4012"
              maxLength={120}
              value={itemName}
              aria-invalid={itemError ? true : undefined}
              onChange={(event) => {
                setItemName(event.target.value);
                if (itemError) setItemError('');
              }}
            />
            {itemError ? (
              <p className="text-xs text-destructive">{itemError}</p>
            ) : null}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="project-item-sku">SKU</Label>
            <Input
              id="project-item-sku"
              className="tnum"
              placeholder="例如：110110145"
              maxLength={40}
              value={itemSku}
              onChange={(event) => setItemSku(event.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="project-item-quantity">数量</Label>
            <Input
              id="project-item-quantity"
              className="tnum"
              type="number"
              min={1}
              max={9999}
              value={itemQuantity}
              onChange={(event) => setItemQuantity(event.target.value)}
            />
          </div>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="project-item-note">备注</Label>
          <Input
            id="project-item-note"
            placeholder="例如：客户指定要 1TB 版本"
            maxLength={300}
            value={itemNote}
            onChange={(event) => setItemNote(event.target.value)}
          />
        </div>
        <div className="flex justify-end">
          <Button
            type="button"
            variant="outline"
            disabled={addItems.isPending}
            onClick={() => void handleAddItem()}
          >
            <Plus className="size-4" />
            {addItems.isPending ? '添加中…' : '添加条目'}
          </Button>
        </div>
      </div>

      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-display">删除这个定制项目？</DialogTitle>
            <DialogDescription>
              将删除「{project.title}」及其 {project.items.length}{' '}
              个产品与配件条目，此操作无法撤销。
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={deleteProject.isPending}
              onClick={() => setConfirmOpen(false)}
            >
              取消
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={deleteProject.isPending}
              onClick={handleDelete}
            >
              {deleteProject.isPending ? '删除中…' : '确认删除'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default ProjectDetail;
