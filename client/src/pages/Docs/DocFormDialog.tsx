import { useEffect } from 'react';
import type { FC } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { Plus, X } from 'lucide-react';
import { useForm } from 'react-hook-form';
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import DocAutoFill from './DocAutoFill';
import { useCreateDoc, useUpdateDoc } from '@/api/presales';
import { getApiErrorMessage } from '@/lib/api-error';
import {
  DOC_CATEGORIES,
  DOC_CATEGORY_LABELS,
  DOC_STATUSES,
  DOC_STATUS_LABELS,
  isDocCategory,
  isDocStatus,
} from '@shared/api.interface';
import type {
  AnalyzeDocResult,
  CreateDocRequest,
  PresalesDoc,
} from '@shared/api.interface';
const MAX_HIGHLIGHTS = 12;

const docFormSchema = z.object({
  name: z.string().min(1, '请填写产品名称').max(120, '产品名称不超过 120 个字符'),
  model: z.string().max(120, '型号不超过 120 个字符'),
  category: z.string().min(1, '请选择资料分类'),
  status: z.string().min(1, '请选择发布状态'),
  summary: z.string().max(200, '一句话简介不超过 200 个字符'),
  highlights: z
    .array(z.string().max(120, '单项核心能力不超过 120 个字符'))
    .max(MAX_HIGHLIGHTS, `核心能力最多 ${MAX_HIGHLIGHTS} 项`),
  specs: z.string(),
  scenarios: z.string(),
  faq: z.string(),
  tags: z.array(z.string().max(40, '单个标签不超过 40 个字符')),
  inProductLine: z.boolean(),
  productUrl: z.string().max(500, '链接不超过 500 个字符'),
});

type DocFormValues = z.infer<typeof docFormSchema>;

const toFormValues = (doc: PresalesDoc | null): DocFormValues => {
  if (!doc) {
    return {
      name: '',
      model: '',
      category: 'other',
      status: 'published',
      summary: '',
      highlights: [],
      specs: '',
      scenarios: '',
      faq: '',
      tags: [],
      inProductLine: true,
      productUrl: '',
    };
  }

  return {
    name: doc.name,
    model: doc.model ?? '',
    category: doc.category,
    status: doc.status,
    summary: doc.summary ?? '',
    highlights: [...doc.highlights],
    specs: doc.specs ?? '',
    scenarios: doc.scenarios ?? '',
    faq: doc.faq ?? '',
    tags: [...doc.tags],
    inProductLine: doc.inProductLine,
    productUrl: doc.productUrl ?? '',
  };
};

const cleanList = (values: string[]): string[] =>
  values.map((value: string) => value.trim()).filter((value) => value.length > 0);

const RequiredMark = () => (
  <span aria-hidden="true" className="text-destructive">
    *
  </span>
);

interface DocFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  doc: PresalesDoc | null;
}

const DocFormDialog: FC<DocFormDialogProps> = ({ open, onOpenChange, doc }) => {
  const isEdit = Boolean(doc);
  const createDoc = useCreateDoc();
  const updateDoc = useUpdateDoc(doc?.id ?? '');
  const form = useForm<DocFormValues>({
    resolver: zodResolver(docFormSchema),
    defaultValues: toFormValues(doc),
  });

  useEffect(() => {
    if (open) form.reset(toFormValues(doc));
  }, [open, doc, form]);

  const isPending = createDoc.isPending || updateDoc.isPending;

  const handleSubmit = form.handleSubmit(async (data: DocFormValues) => {
    const payload: CreateDocRequest = {
      name: data.name.trim(),
      category: isDocCategory(data.category) ? data.category : 'other',
      status: isDocStatus(data.status) ? data.status : 'published',
      model: data.model.trim() || undefined,
      summary: data.summary.trim() || undefined,
      highlights: cleanList(data.highlights),
      specs: data.specs.trim() || undefined,
      scenarios: data.scenarios.trim() || undefined,
      faq: data.faq.trim() || undefined,
      tags: cleanList(data.tags),
      inProductLine: data.inProductLine,
      productUrl: data.productUrl.trim() || undefined,
    };

    try {
      if (doc) {
        await updateDoc.mutateAsync(payload);
        toast.success('资料已更新');
      } else {
        await createDoc.mutateAsync(payload);
        toast.success('资料已创建');
      }
      onOpenChange(false);
    } catch (error: unknown) {
      toast.error(getApiErrorMessage(error, '保存失败，请稍后重试'));
    }
  });

  const handleAnalyzed = (result: AnalyzeDocResult) => {
    form.setValue('name', result.name, { shouldValidate: true });
    form.setValue('model', result.model);
    form.setValue('category', result.category, { shouldValidate: true });
    form.setValue('summary', result.summary);
    form.setValue('highlights', result.highlights);
    form.setValue('specs', result.specs);
    form.setValue('scenarios', result.scenarios);
    form.setValue('faq', result.faq);
    form.setValue('tags', result.tags);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="font-display">
            {isEdit ? '编辑产品资料' : '新增产品资料'}
          </DialogTitle>
          <DialogDescription>
            技术参数与常见问题会作为售前问答、方案生成的回答依据，尽量写全。
          </DialogDescription>
        </DialogHeader>

        <DocAutoFill disabled={isPending} onAnalyzed={handleAnalyzed} />

        <Form {...form}>
          <form onSubmit={handleSubmit} className="space-y-6">
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField
                control={form.control}
                name="name"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>
                      产品名称 <RequiredMark />
                    </FormLabel>
                    <FormControl>
                      <Input
                        placeholder="例如：reComputer J4012"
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
                name="model"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>型号</FormLabel>
                    <FormControl>
                      <Input
                        placeholder="例如：J4012-8GB"
                        maxLength={120}
                        className="tnum"
                        {...field}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <FormField
                control={form.control}
                name="category"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>
                      资料分类 <RequiredMark />
                    </FormLabel>
                    <Select
                      value={field.value}
                      onValueChange={field.onChange}
                    >
                      <FormControl>
                        <SelectTrigger className="w-full">
                          <SelectValue placeholder="请选择分类" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {DOC_CATEGORIES.map((category) => (
                          <SelectItem key={category} value={category}>
                            {DOC_CATEGORY_LABELS[category]}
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
                name="status"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>发布状态</FormLabel>
                    <Select
                      value={field.value}
                      onValueChange={field.onChange}
                    >
                      <FormControl>
                        <SelectTrigger className="w-full">
                          <SelectValue placeholder="请选择状态" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {DOC_STATUSES.map((status) => (
                          <SelectItem key={status} value={status}>
                            {DOC_STATUS_LABELS[status]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <FormField
                control={form.control}
                name="inProductLine"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>产品线归属</FormLabel>
                    <div className="flex items-center gap-3">
                      <FormControl>
                        <Switch
                          checked={field.value}
                          onCheckedChange={field.onChange}
                          aria-label="属于本团队产品线"
                        />
                      </FormControl>
                      <span className="text-sm text-muted-foreground">
                        {field.value
                          ? '属于本团队产品线，问答与方案中可直接推荐'
                          : '不属于本产品线，问答中只会告知客户不在我们的产品范围'}
                      </span>
                    </div>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="productUrl"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>商品详情页链接</FormLabel>
                    <FormControl>
                      <Input
                        placeholder="https://www.seeedstudio.com/..."
                        maxLength={500}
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
              name="summary"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>一句话简介</FormLabel>
                  <FormControl>
                    <Textarea
                      rows={2}
                      maxLength={200}
                      placeholder="一句话说明这颗产品是什么、面向什么场景"
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="highlights"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>核心能力</FormLabel>
                  <div className="space-y-2">
                    {field.value.map((item: string, index: number) => (
                      <div
                        key={`highlight-${index}`}
                        className="flex items-center gap-2"
                      >
                        <Input
                          value={item}
                          aria-label={`第 ${index + 1} 项核心能力`}
                          placeholder="例如：8 TOPS INT8 算力"
                          maxLength={120}
                          onChange={(event) => {
                            const next: string[] = [...field.value];
                            next[index] = event.target.value;
                            field.onChange(next);
                          }}
                        />
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={`删除第 ${index + 1} 项核心能力`}
                          onClick={() => {
                            field.onChange(
                              field.value.filter(
                                (_: string, i: number) => i !== index,
                              ),
                            );
                          }}
                        >
                          <X className="size-4" />
                        </Button>
                      </div>
                    ))}
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={field.value.length >= MAX_HIGHLIGHTS}
                      onClick={() => field.onChange([...field.value, ''])}
                    >
                      <Plus className="size-4" />
                      添加核心能力
                    </Button>
                  </div>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="specs"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>技术参数</FormLabel>
                  <FormControl>
                    <Textarea
                      rows={6}
                      placeholder={'每行一项，例如：\nAI 算力：8 TOPS @ INT8\n内存：8GB LPDDR5'}
                      className="tnum min-h-32"
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="scenarios"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>应用场景</FormLabel>
                  <FormControl>
                    <Textarea
                      rows={3}
                      placeholder="例如：产线视觉质检、移动机器人导航、边缘视频分析"
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="faq"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>常见问题</FormLabel>
                  <FormControl>
                    <Textarea
                      rows={4}
                      placeholder={'每行一条，例如：\n是否支持 12V 宽压输入？—— 支持 9–24V。'}
                      {...field}
                    />
                  </FormControl>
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
                  <div className="space-y-2">
                    {field.value.map((item: string, index: number) => (
                      <div
                        key={`tag-${index}`}
                        className="flex items-center gap-2"
                      >
                        <Input
                          value={item}
                          aria-label={`第 ${index + 1} 个标签`}
                          placeholder="例如：机器人、Jetson"
                          maxLength={40}
                          onChange={(event) => {
                            const next: string[] = [...field.value];
                            next[index] = event.target.value;
                            field.onChange(next);
                          }}
                        />
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={`删除第 ${index + 1} 个标签`}
                          onClick={() => {
                            field.onChange(
                              field.value.filter(
                                (_: string, i: number) => i !== index,
                              ),
                            );
                          }}
                        >
                          <X className="size-4" />
                        </Button>
                      </div>
                    ))}
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => field.onChange([...field.value, ''])}
                    >
                      <Plus className="size-4" />
                      添加标签
                    </Button>
                  </div>
                  <FormMessage />
                </FormItem>
              )}
            />

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                disabled={isPending}
              >
                取消
              </Button>
              <Button type="submit" disabled={isPending}>
                {isPending ? '保存中…' : isEdit ? '保存修改' : '创建资料'}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
};

export default DocFormDialog;
