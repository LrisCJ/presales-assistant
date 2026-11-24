import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { Sparkles } from 'lucide-react';
import { z } from 'zod';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';
import { Textarea } from '@/components/ui/textarea';
import DocPicker from './DocPicker';
import type { AskRequest } from './types';
import type { PresalesDoc } from '@shared/api.interface';

const askSchema = z.object({
  question: z
    .string()
    .trim()
    .min(2, '请把客户问题写清楚，至少 2 个字符')
    .max(4000, '问题最多 4000 个字符'),
  customer: z.string().trim().max(80, '客户或项目名称最多 80 个字符'),
  docIds: z.array(z.string()).max(5, '最多关联 5 条资料'),
});

type AskFormValues = z.infer<typeof askSchema>;

interface AskPanelProps {
  docs: PresalesDoc[];
  docsLoading: boolean;
  generating: boolean;
  onSubmit: (request: AskRequest) => void;
}

const AskPanel = ({
  docs,
  docsLoading,
  generating,
  onSubmit,
}: AskPanelProps) => {
  const form = useForm<AskFormValues>({
    resolver: zodResolver(askSchema),
    defaultValues: { question: '', customer: '', docIds: [] },
  });

  const questionLength: number = form.watch('question').length;

  const submit = form.handleSubmit((values: AskFormValues) => {
    const request: AskRequest = {
      question: values.question,
      customer: values.customer,
      docIds: values.docIds,
    };
    onSubmit(request);
  });

  return (
    <Card className="min-w-0 p-5">
      <div className="space-y-1">
        <h2 className="scale-rule text-sm font-medium text-foreground">
          客户问题
        </h2>
        <p className="pl-3 text-xs leading-5 text-muted-foreground">
          贴入客户原话，说清型号需求与应用场景，回答会更准。
        </p>
      </div>

      <Form {...form}>
        <form onSubmit={submit} className="mt-4 space-y-4">
          <FormField
            control={form.control}
            name="question"
            render={({ field }) => (
              <FormItem>
                <FormLabel>
                  问题内容{' '}
                  <span aria-hidden="true" className="text-destructive">
                    *
                  </span>
                </FormLabel>
                <FormControl>
                  <Textarea
                    placeholder="例如：客户要做园区巡检机器人，需要边缘算力支持 8 路视频推理，你们哪款设备合适？"
                    className="min-h-32 resize-y"
                    {...field}
                  />
                </FormControl>
                <div className="flex items-start justify-between gap-3">
                  <FormMessage />
                  <span className="tnum ml-auto shrink-0 text-[11px] text-muted-foreground">
                    {questionLength}/4000
                  </span>
                </div>
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="docIds"
            render={({ field }) => (
              <FormItem>
                <FormLabel>关联产品资料</FormLabel>
                <FormControl>
                  <DocPicker
                    docs={docs}
                    loading={docsLoading}
                    value={field.value}
                    onChange={field.onChange}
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
                <FormLabel>客户 / 项目名称</FormLabel>
                <FormControl>
                  <Input placeholder="选填，例如：深圳某园区巡检项目" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          <div className="space-y-2">
            <Button type="submit" className="w-full" disabled={generating}>
              {generating ? (
                <>
                  <Spinner className="size-4" />
                  生成中…
                </>
              ) : (
                <>
                  <Sparkles className="size-4" />
                  生成回答
                </>
              )}
            </Button>
            <p className="text-[11px] leading-5 text-muted-foreground">
              回答只基于已发布的技术资料，对外发送前请核对型号与参数。
            </p>
          </div>
        </form>
      </Form>
    </Card>
  );
};

export default AskPanel;
