import { useState } from 'react';
import { Link } from 'react-router-dom';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { CircleCheck, Save } from 'lucide-react';
import { toast } from 'sonner';
import { z } from 'zod';

import { logger } from '@lark-apaas/client-toolkit/logger';

import { useCreateRecord } from '@/api/presales';
import { Button } from '@/components/ui/button';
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
import { getApiErrorMessage } from '@/lib/api-error';
import type {
  CreateRecordRequest,
  PresalesRecord,
} from '@shared/api.interface';

const saveSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, '请填写记录标题')
    .max(80, '标题最多 80 个字符'),
  customer: z.string().trim().max(80, '客户名称最多 80 个字符'),
});

type SaveFormValues = z.infer<typeof saveSchema>;

interface SaveRecordPanelProps {
  question: string;
  answer: string;
  docIds: string[];
  defaultTitle: string;
  defaultCustomer: string;
}

const SaveRecordPanel = ({
  question,
  answer,
  docIds,
  defaultTitle,
  defaultCustomer,
}: SaveRecordPanelProps) => {
  const createRecord = useCreateRecord();
  const [savedRecord, setSavedRecord] = useState<PresalesRecord | null>(null);

  const form = useForm<SaveFormValues>({
    resolver: zodResolver(saveSchema),
    defaultValues: { title: defaultTitle, customer: defaultCustomer },
  });

  const submit = form.handleSubmit(async (values: SaveFormValues) => {
    const request: CreateRecordRequest = {
      type: 'question',
      title: values.title,
      input: question,
      content: answer,
      docIds,
    };
    if (values.customer) request.customer = values.customer;

    try {
      const record: PresalesRecord = await createRecord.mutateAsync(request);
      setSavedRecord(record);
      toast.success('已保存到记录');
    } catch (error) {
      logger.error('保存售前问答记录失败', error);
      toast.error('保存失败', {
        description: getApiErrorMessage(error, '保存失败，请稍后重试'),
      });
    }
  });

  if (savedRecord) {
    return (
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-md border border-primary/30 bg-accent/60 p-3">
        <p className="flex min-w-0 items-center gap-2 text-xs text-foreground">
          <CircleCheck className="size-4 shrink-0 text-primary" />
          <span className="truncate">已保存：{savedRecord.title}</span>
        </p>
        <Button asChild variant="outline" size="sm">
          <Link to="/records">查看记录</Link>
        </Button>
      </div>
    );
  }

  return (
    <Form {...form}>
      <form
        onSubmit={submit}
        className="mt-4 space-y-4 rounded-md border border-border bg-card p-4"
      >
        <p className="scale-rule text-xs font-medium text-foreground">
          保存到记录
        </p>
        <div className="flex flex-col gap-4 sm:flex-row">
          <FormField
            control={form.control}
            name="title"
            render={({ field }) => (
              <FormItem className="min-w-0 flex-1">
                <FormLabel>记录标题</FormLabel>
                <FormControl>
                  <Input placeholder="记录标题" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="customer"
            render={({ field }) => (
              <FormItem className="min-w-0 flex-1">
                <FormLabel>客户名称</FormLabel>
                <FormControl>
                  <Input placeholder="选填" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
        </div>
        <div className="flex justify-end">
          <Button type="submit" size="sm" disabled={createRecord.isPending}>
            {createRecord.isPending ? (
              <>
                <Spinner className="size-3.5" />
                保存中…
              </>
            ) : (
              <>
                <Save className="size-4" />
                保存到记录
              </>
            )}
          </Button>
        </div>
      </form>
    </Form>
  );
};

export default SaveRecordPanel;
