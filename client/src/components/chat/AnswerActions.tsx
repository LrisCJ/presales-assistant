import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { CircleCheck, FileText, Library, Save } from 'lucide-react';
import { toast } from 'sonner';
import { z } from 'zod';

import { logger } from '@lark-apaas/client-toolkit/logger';

import { useCreateRecord } from '@/api/presales';
import FaqFormDialog from '@/components/faq/FaqFormDialog';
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
import { Spinner } from '@/components/ui/spinner';
import { getApiErrorMessage } from '@/lib/api-error';
import { suggestKeywords } from '@/utils/faq-keywords';
import DocLinkPanel from './DocLinkPanel';
import type {
  AiContextDoc,
  AiContextDocLink,
  CreateRecordRequest,
  FaqItem,
  PresalesRecord,
} from '@shared/api.interface';

const TITLE_MAX = 40;

const saveSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, '请填写记录标题')
    .max(80, '标题最多 80 个字符'),
  customer: z.string().trim().max(80, '客户名称最多 80 个字符'),
});

type SaveFormValues = z.infer<typeof saveSchema>;

interface AnswerActionsProps {
  /** 该回答对应的用户提问 */
  question: string;
  answer: string;
  /** 资料类问题命中的型号与文件链接 */
  docLinks?: AiContextDocLink[];
  /** 本轮注入上下文的产品资料 */
  presalesDocs?: AiContextDoc[];
}

const AnswerActions = ({
  question,
  answer,
  docLinks,
  presalesDocs,
}: AnswerActionsProps) => {
  const navigate = useNavigate();
  const createRecord = useCreateRecord();
  const [recordOpen, setRecordOpen] = useState(false);
  const [faqOpen, setFaqOpen] = useState(false);
  const [savedRecord, setSavedRecord] = useState<PresalesRecord | null>(null);
  const [savedFaq, setSavedFaq] = useState<FaqItem | null>(null);

  const form = useForm<SaveFormValues>({
    resolver: zodResolver(saveSchema),
    defaultValues: {
      title: question.trim().slice(0, TITLE_MAX),
      customer: '',
    },
  });

  const submitRecord = form.handleSubmit(async (values: SaveFormValues) => {
    const docIds: string[] = (presalesDocs ?? []).map(
      (doc: AiContextDoc) => doc.id,
    );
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
      setRecordOpen(false);
      toast.success('已保存到记录');
    } catch (error) {
      logger.error('保存售前问答记录失败', error);
      toast.error('保存失败', {
        description: getApiErrorMessage(error, '保存失败，请稍后重试'),
      });
    }
  });

  const goSolution = (): void => {
    navigate(`/solution?question=${encodeURIComponent(question)}`);
  };

  const links: AiContextDocLink[] = docLinks ?? [];

  return (
    <div className="space-y-6 transition-colors duration-200">
      {links.length > 0 ? <DocLinkPanel links={links} /> : null}

      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-4">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={Boolean(savedRecord)}
            onClick={() => setRecordOpen(true)}
          >
            <Save className="size-3.5" />
            保存记录
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={goSolution}>
            <FileText className="size-3.5" />
            生成方案
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={Boolean(savedFaq)}
            onClick={() => setFaqOpen(true)}
          >
            <Library className="size-3.5" />
            收录 FAQ
          </Button>
        </div>

        {savedRecord ? (
          <p className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
            <CircleCheck className="size-3.5 shrink-0 text-primary" />
            <span className="truncate">已保存到记录：{savedRecord.title}</span>
            <Link
              to="/records"
              className="text-primary underline-offset-2 hover:underline"
            >
              去记录查看
            </Link>
          </p>
        ) : null}

        {savedFaq ? (
          <p className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
            <CircleCheck className="size-3.5 shrink-0 text-primary" />
            <span className="truncate">已提交到 FAQ 库，待审核</span>
            <Link
              to="/faq"
              className="text-primary underline-offset-2 hover:underline"
            >
              去 FAQ 库查看
            </Link>
          </p>
        ) : null}
      </div>

      <Dialog open={recordOpen} onOpenChange={setRecordOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>保存到记录</DialogTitle>
            <DialogDescription>
              保存后可在「记录」里继续提问，或基于这条问答生成技术方案。
            </DialogDescription>
          </DialogHeader>
          <Form {...form}>
            <form onSubmit={submitRecord} className="space-y-4">
              <FormField
                control={form.control}
                name="title"
                render={({ field }) => (
                  <FormItem>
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
                  <FormItem>
                    <FormLabel>客户名称</FormLabel>
                    <FormControl>
                      <Input placeholder="选填" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <DialogFooter className="gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setRecordOpen(false)}
                >
                  取消
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  disabled={createRecord.isPending}
                >
                  {createRecord.isPending ? (
                    <>
                      <Spinner className="size-3.5" />
                      保存中…
                    </>
                  ) : (
                    <>
                      <Save className="size-3.5" />
                      保存到记录
                    </>
                  )}
                </Button>
              </DialogFooter>
            </form>
          </Form>
        </DialogContent>
      </Dialog>

      {faqOpen ? (
        <FaqFormDialog
          mode="create"
          initialQuestion={question}
          initialAnswer={answer}
          initialKeywords={suggestKeywords(question)}
          onClose={() => setFaqOpen(false)}
          onSaved={(item: FaqItem) => {
            setSavedFaq(item);
            setFaqOpen(false);
          }}
        />
      ) : null}
    </div>
  );
};

export default AnswerActions;
