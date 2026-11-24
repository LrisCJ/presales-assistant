/* 前后端共享的类型写在这里 */

export const DOC_CATEGORIES = [
  'robot',
  'edge_ai',
  'sensor',
  'module',
  'software',
  'other',
] as const;
export type DocCategory = (typeof DOC_CATEGORIES)[number];
export const isDocCategory = (v: string): v is DocCategory =>
  (DOC_CATEGORIES as readonly string[]).includes(v);
export const DOC_CATEGORY_LABELS: Record<DocCategory, string> = {
  robot: '机器人本体',
  edge_ai: '边缘 AI 计算',
  sensor: '传感与采集',
  module: '模组与配件',
  software: '软件与服务',
  other: '其他',
};

export const DOC_STATUSES = ['published', 'draft'] as const;
export type DocStatus = (typeof DOC_STATUSES)[number];
export const isDocStatus = (v: string): v is DocStatus =>
  (DOC_STATUSES as readonly string[]).includes(v);
export const DOC_STATUS_LABELS: Record<DocStatus, string> = {
  published: '已发布',
  draft: '草稿',
};

export const PRESALES_RECORD_TYPES = ['question', 'solution'] as const;
export type PresalesRecordType = (typeof PRESALES_RECORD_TYPES)[number];
export const isPresalesRecordType = (v: string): v is PresalesRecordType =>
  (PRESALES_RECORD_TYPES as readonly string[]).includes(v);
export const PRESALES_RECORD_TYPE_LABELS: Record<PresalesRecordType, string> = {
  question: '售前问答',
  solution: '技术方案',
};

export interface PresalesDoc {
  id: string;
  name: string;
  model: string | null;
  category: DocCategory;
  summary: string | null;
  highlights: string[];
  specs: string | null;
  scenarios: string | null;
  faq: string | null;
  tags: string[];
  status: DocStatus;
  createdAt: string;
  updatedAt: string;
  createdBy: string | null;
}

export interface CreateDocRequest {
  name: string;
  model?: string;
  category: DocCategory;
  summary?: string;
  highlights?: string[];
  specs?: string;
  scenarios?: string;
  faq?: string;
  tags?: string[];
  status?: DocStatus;
}

export type UpdateDocRequest = Partial<CreateDocRequest>;

export interface DocListQuery {
  keyword?: string;
  category?: DocCategory;
  status?: DocStatus;
  page?: number;
  pageSize?: number;
}

export interface DocListResponse {
  items: PresalesDoc[];
  total: number;
  page: number;
  pageSize: number;
}

export interface AiContextDoc {
  id: string;
  name: string;
  category: DocCategory;
  model: string | null;
}

export interface AiContextRequest {
  question: string;
  docIds?: string[];
}

export interface AiContextResponse {
  context: string;
  docs: AiContextDoc[];
}

export interface PresalesRecordSummary {
  id: string;
  type: PresalesRecordType;
  title: string;
  customer: string | null;
  preview: string;
  createdAt: string;
  createdBy: string | null;
}

export interface PresalesRecord extends PresalesRecordSummary {
  input: string;
  content: string;
  docIds: string[];
  docNames: string[];
}

export interface CreateRecordRequest {
  type: PresalesRecordType;
  title: string;
  customer?: string;
  input: string;
  content: string;
  docIds?: string[];
}

export interface RecordListQuery {
  type?: PresalesRecordType;
  keyword?: string;
  page?: number;
  pageSize?: number;
}

export interface RecordListResponse {
  items: PresalesRecordSummary[];
  total: number;
  page: number;
  pageSize: number;
}

export interface PresalesStats {
  docCount: number;
  questionCount: number;
  solutionCount: number;
}
