import { z } from 'zod';

export const projectFormSchema = z.object({
  title: z.string().min(1, '请填写项目标题').max(120, '标题不超过 120 个字符'),
  customer: z.string().max(120, '客户不超过 120 个字符'),
  requirement: z
    .string()
    .min(1, '请填写客户需求')
    .max(2000, '需求不超过 2000 个字符'),
  tags: z.string().max(200, '标签不超过 200 个字符'),
  status: z.string().min(1, '请选择项目状态'),
  note: z.string().max(2000, '定制说明不超过 2000 个字符'),
});

export type ProjectFormValues = z.infer<typeof projectFormSchema>;

export const EMPTY_PROJECT_FORM_VALUES: ProjectFormValues = {
  title: '',
  customer: '',
  requirement: '',
  tags: '',
  status: 'evaluating',
  note: '',
};

export const parseTags = (value: string): string[] =>
  value
    .split(/[,，]/)
    .map((tag: string) => tag.trim())
    .filter((tag: string) => tag.length > 0);
