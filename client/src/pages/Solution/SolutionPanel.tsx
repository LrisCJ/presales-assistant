import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { Sparkles } from 'lucide-react';
import { z } from 'zod';

import { Button } from '@/components/ui/button';
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';
import { Textarea } from '@/components/ui/textarea';
import type { PresalesDoc } from '@shared/api.interface';
import DocPicker, { MAX_LINKED_DOCS } from './DocPicker';

const solutionFormSchema = z.object({
  customer: z
    .string()
    .trim()
    .min(1, '请填写客户或项目名称')
    .max(80, '名称最多 80 个字'),
  industry: z.string().trim().max(60, '行业或场景最多 60 个字'),
  question: z
    .string()
    .trim()
    .min(10, '需求描述至少 10 个字')
    .max(6000, '需求描述最多 6000 个字'),
  docIds: z
    .array(z.string())
    .max(MAX_LINKED_DOCS, `最多关联 ${MAX_LINKED_DOCS} 条资料`),
});

export type SolutionFormValues = z.infer<typeof solutionFormSchema>;

interface SolutionPanelProps {
  docs: PresalesDoc[];
  isGenerating: boolean;
  /** 从问答页「生成方案」进入时预填的客户需求 */
  initialQuestion?: string;
  onSubmit: (values: SolutionFormValues) => void;
}

const SolutionPanel = ({
  docs,
  isGenerating,
  initialQuestion,
  onSubmit,
}: SolutionPanelProps) => {
  const form = useForm<SolutionFormValues>({
    resolver: zodResolver(solutionFormSchema),
    defaultValues: {
      customer: '',
      industry: '',
      question: initialQuestion ?? '',
      docIds: [],
    },
  });

  const questionValue = form.watch('question');

  const handleSubmit = form.handleSubmit((values: SolutionFormValues) => {
    onSubmit({
      customer: values.customer,
      industry: values.industry,
      question: values.question,
      docIds: values.docIds,
    });
  });

  return (
    <section className="rounded-lg border border-border bg-card p-5 shadow-sm">
      <p className="scale-rule text-xs font-medium text-foreground">客户需求</p>
      <p className="mt-2 text-xs leading-5 text-muted-foreground">
        写清客户的场景、负载与接口要求，信息越具体，方案越可用。
      </p>

      <Form {...form}>
        <form onSubmit={handleSubmit} className="mt-4 space-y-4" noValidate>
          <FormField
            control={form.control}
            name="customer"
            render={({ field }) => (
              <FormItem>
                <FormLabel>
                  客户 / 项目名称{' '}
                  <span aria-hidden="true" className="text-destructive">
                    *
                  </span>
                </FormLabel>
                <FormControl>
                  <Input
                    placeholder="例如：某汽车零部件产线视觉质检项目"
                    disabled={isGenerating}
                    {...field}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="industry"
            render={({ field }) => (
              <FormItem>
                <FormLabel>行业或场景</FormLabel>
                <FormControl>
                  <Input
                    placeholder="例如：3C 制造 / 汽车零部件 / 仓储物流"
                    disabled={isGenerating}
                    {...field}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="question"
            render={({ field }) => (
              <FormItem>
                <div className="flex items-baseline justify-between gap-2">
                  <FormLabel>
                    客户需求描述{' '}
                    <span aria-hidden="true" className="text-destructive">
                      *
                    </span>
                  </FormLabel>
                  <span className="tnum text-[11px] text-muted-foreground">
                    {questionValue.length} / 6000
                  </span>
                </div>
                <FormControl>
                  <Textarea
                    rows={9}
                    placeholder="例如：产线需要在 5 米距离识别 0.5mm 缺陷，节拍 2 秒/件，现场粉尘、振动，要求本地推理不上云，接口需支持 GigE 相机与 PLC 通讯……"
                    className="resize-y"
                    disabled={isGenerating}
                    {...field}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="docIds"
            render={({ field }) => (
              <FormItem>
                <FormLabel>关联产品</FormLabel>
                <FormControl>
                  <DocPicker
                    docs={docs}
                    value={field.value}
                    onChange={field.onChange}
                    disabled={isGenerating}
                  />
                </FormControl>
                <FormDescription>
                  最多关联 {MAX_LINKED_DOCS} 条资料；不选时
                  从全部资料中自动检索。
                </FormDescription>
                <FormMessage />
              </FormItem>
            )}
          />

          <Button
            type="submit"
            className="w-full sm:w-auto"
            disabled={isGenerating}
            data-ai-section-type="button"
          >
            {isGenerating ? (
              <>
                <Spinner className="size-4" />
                正在生成方案
              </>
            ) : (
              <>
                <Sparkles className="size-4" />
                生成技术方案
              </>
            )}
          </Button>
        </form>
      </Form>
    </section>
  );
};

export default SolutionPanel;
