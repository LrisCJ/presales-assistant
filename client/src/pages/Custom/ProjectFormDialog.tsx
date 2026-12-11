import { useEffect } from 'react';
import type { FC } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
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
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { useCreateProject } from '@/api/custom';
import { getApiErrorMessage } from '@/lib/api-error';
import {
  CUSTOM_PROJECT_STATUSES,
  CUSTOM_PROJECT_STATUS_LABELS,
  isCustomProjectStatus,
} from '@shared/api.interface';
import type {
  CreateCustomProjectRequest,
  CustomProject,
} from '@shared/api.interface';

import {
  EMPTY_PROJECT_FORM_VALUES,
  parseTags,
  projectFormSchema,
  type ProjectFormValues,
} from './ProjectFormSchema';

const RequiredMark = () => (
  <span aria-hidden="true" className="text-destructive">
    *
  </span>
);

interface ProjectFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: (project: CustomProject) => void;
}

const ProjectFormDialog: FC<ProjectFormDialogProps> = ({
  open,
  onOpenChange,
  onCreated,
}) => {
  const createProject = useCreateProject();
  const form = useForm<ProjectFormValues>({
    resolver: zodResolver(projectFormSchema),
    defaultValues: { ...EMPTY_PROJECT_FORM_VALUES },
  });

  useEffect(() => {
    if (open) form.reset({ ...EMPTY_PROJECT_FORM_VALUES });
  }, [open, form]);

  const handleSubmit = form.handleSubmit(async (data: ProjectFormValues) => {
    const payload: CreateCustomProjectRequest = {
      title: data.title.trim(),
      requirement: data.requirement.trim(),
      customer: data.customer.trim() || undefined,
      tags: parseTags(data.tags),
      status: isCustomProjectStatus(data.status) ? data.status : 'evaluating',
      note: data.note.trim() || undefined,
    };

    try {
      const project: CustomProject = await createProject.mutateAsync(payload);
      toast.success('项目已创建');
      onOpenChange(false);
      onCreated(project);
    } catch (error: unknown) {
      toast.error(getApiErrorMessage(error, '创建项目失败，请稍后重试'));
    }
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="font-display">新建定制项目</DialogTitle>
          <DialogDescription>
            记录客户需求与状态，再在项目里补充确认过的产品、可选配配件与定制说明。
          </DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={handleSubmit} className="space-y-6">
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
                      <Input
                        placeholder="例如：J4012 视觉检测产线定制"
                        maxLength={120}
                        {...field}
                      />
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
                      <Input
                        placeholder="例如：深圳某自动化设备厂"
                        maxLength={120}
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
              name="requirement"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>
                    客户需求 <RequiredMark />
                  </FormLabel>
                  <FormControl>
                    <Textarea
                      placeholder="客户要做什么、现场条件、必须满足的接口与数量"
                      rows={4}
                      maxLength={2000}
                      {...field}
                    />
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
                        placeholder="多个标签用逗号分隔，如 视觉, 产线"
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

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                disabled={createProject.isPending}
                onClick={() => onOpenChange(false)}
              >
                取消
              </Button>
              <Button type="submit" disabled={createProject.isPending}>
                {createProject.isPending ? '创建中…' : '创建项目'}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
};

export default ProjectFormDialog;
