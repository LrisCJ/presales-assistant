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

export const LINK_CANDIDATE_STATUSES = [
  'pending',
  'approved',
  'rejected',
] as const;
export type LinkCandidateStatus = (typeof LINK_CANDIDATE_STATUSES)[number];
export const isLinkCandidateStatus = (
  v: string,
): v is LinkCandidateStatus =>
  (LINK_CANDIDATE_STATUSES as readonly string[]).includes(v);
export const LINK_CANDIDATE_STATUS_LABELS: Record<LinkCandidateStatus, string> = {
  pending: '待审核',
  approved: '已入库',
  rejected: '已驳回',
};

/** 问题里带了商详链接、但资料库未收录的产品：抓页面原文登记，等人工审核入库 */
export interface LinkCandidate {
  id: string;
  productName: string | null;
  sku: string | null;
  productUrl: string;
  pageTitle: string | null;
  specLines: string[];
  partLines: string[];
  docLines: string[];
  status: LinkCandidateStatus;
  hitCount: number;
  lastQuestion: string | null;
  lastSeenAt: string;
  docId: string | null;
  createdAt: string;
  reviewedAt: string | null;
}

export interface LinkCandidateListQuery {
  status?: LinkCandidateStatus;
  keyword?: string;
  page?: number;
  pageSize?: number;
}

export interface LinkCandidateListResponse {
  items: LinkCandidate[];
  total: number;
  page: number;
  pageSize: number;
}

export interface LinkCandidateSummary {
  pending: number;
  approved: number;
  rejected: number;
}

/** 审核通过时写入资料库的字段；不传则用链接页抓到的名称与分类 other */
export interface ApproveLinkCandidateRequest {
  name?: string;
  model?: string;
  category?: DocCategory;
  inProductLine?: boolean;
}

export interface PresalesDoc {
  id: string;
  name: string;
  model: string | null;
  /** 按型号在 SKU 目录中匹配到的主 SKU；未匹配到时为 null */
  sku: string | null;
  category: DocCategory;
  summary: string | null;
  highlights: string[];
  specs: string | null;
  scenarios: string | null;
  faq: string | null;
  tags: string[];
  status: DocStatus;
  inProductLine: boolean;
  productUrl: string | null;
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
  inProductLine?: boolean;
  productUrl?: string;
}

export type UpdateDocRequest = Partial<CreateDocRequest>;

export const DOC_ANALYZE_MAX_FILES = 5;
export const DOC_IMPORT_MAX_FILES = 8;

export interface DocSourceFile {
  fileName: string;
  bucketId: string;
  filePath: string;
  downloadUrl?: string;
}

export interface AnalyzeDocRequest {
  files: DocSourceFile[];
}

export interface AnalyzeDocResult {
  name: string;
  model: string;
  category: DocCategory;
  summary: string;
  highlights: string[];
  specs: string;
  scenarios: string;
  faq: string;
  tags: string[];
  sourceChars: number;
  truncated: boolean;
  sourceFiles: string[];
}

export interface ImportDocsRequest {
  files: DocSourceFile[];
}

export interface ImportedDocSummary {
  id: string;
  name: string;
  model: string | null;
  category: DocCategory;
  sourceFile: string;
}

export interface ImportDocFailure {
  fileName: string;
  message: string;
}

export interface ImportDocsResult {
  imported: ImportedDocSummary[];
  failed: ImportDocFailure[];
}

export interface ImportMaterialItem {
  fileName: string;
  bucketId: string;
  filePath: string;
  downloadUrl?: string;
  title?: string;
  tags?: string[];
}

export interface ImportedMaterialSummary {
  id: string;
  title: string;
  status: string;
}

export interface ImportMaterialFailure {
  fileName: string;
  message: string;
}

export interface ImportMaterialsResult {
  imported: ImportedMaterialSummary[];
  failed: ImportMaterialFailure[];
}

export interface ImportMaterialsManifestResult extends ImportMaterialsResult {
  nextOffset: number;
  total: number;
}

export interface DocListQuery {
  keyword?: string;
  category?: DocCategory;
  status?: DocStatus;
  inProductLine?: boolean;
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
  sku: string | null;
}

export interface AiContextRequest {
  question: string;
  docIds?: string[];
  /** solution 时强制注入参数对比表产品目录作为推荐候选池 */
  mode?: 'question' | 'solution';
}

export interface AiContextProduct {
  sku: string;
  productName: string;
  productUrl: string | null;
  wikiUrl: string | null;
  /** 商详页 / Wiki 解析到的文档；未触发文档抓取时为空数组 */
  documents: ProductDocument[];
  /** 商详页原文规格摘录（按问题挑选） */
  specLines: string[];
  /** 最新一条出厂固件记录 */
  flash: ProductFlashInfo | null;
  flashCount: number;
}

export interface AiContextFileLink {
  label: string;
  title: string;
  url: string;
}

/** 客户索要图纸 / 开发资料时，命中的型号与其商详、文件链接 */
export interface AiContextDocLink {
  productName: string;
  sku: string;
  productUrl: string | null;
  category: 'board' | 'whole';
  files: AiContextFileLink[];
}

export interface AiContextResponse {
  context: string;
  docs: AiContextDoc[];
  products: AiContextProduct[];
  /** 资料类问题命中的型号与链接，供页面直接展示，不依赖模型抄写 */
  docLinks?: AiContextDocLink[];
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

// ── 固定取值 ──

export const MATERIAL_SOURCE_TYPES = ['file', 'web_link', 'lark_doc', 'github_repo'] as const;
export type MaterialSourceType = (typeof MATERIAL_SOURCE_TYPES)[number];
export const isMaterialSourceType = (value: string): value is MaterialSourceType =>
  (MATERIAL_SOURCE_TYPES as readonly string[]).includes(value);
export const MATERIAL_SOURCE_TYPE_LABELS: Record<MaterialSourceType, string> = {
  file: '文件',
  web_link: '网页',
  lark_doc: '飞书文档',
  github_repo: 'GitHub',
};

export const MATERIAL_STATUSES = ['pending', 'processing', 'ready', 'failed'] as const;
export type MaterialStatus = (typeof MATERIAL_STATUSES)[number];
export const isMaterialStatus = (value: string): value is MaterialStatus =>
  (MATERIAL_STATUSES as readonly string[]).includes(value);
export const MATERIAL_STATUS_LABELS: Record<MaterialStatus, string> = {
  pending: '待处理',
  processing: '处理中',
  ready: '就绪',
  failed: '失败',
};

export const FILE_TYPES = ['pdf', 'docx', 'xlsx', 'pptx', 'md', 'txt', 'csv', 'unknown'] as const;
export type FileType = (typeof FILE_TYPES)[number];
export const isFileType = (value: string): value is FileType =>
  (FILE_TYPES as readonly string[]).includes(value);
export const FILE_TYPE_LABELS: Record<FileType, string> = {
  pdf: 'PDF',
  docx: 'Word',
  xlsx: 'Excel',
  pptx: 'PPT',
  md: 'Markdown',
  txt: 'TXT',
  csv: 'CSV',
  unknown: '未知',
};

export const CHAT_CHANNELS = ['web', 'lark_bot'] as const;
export type ChatChannel = (typeof CHAT_CHANNELS)[number];

export const FEEDBACK_TYPES = ['positive', 'negative'] as const;
export type FeedbackType = (typeof FEEDBACK_TYPES)[number];
export const isFeedbackType = (value: string): value is FeedbackType =>
  (FEEDBACK_TYPES as readonly string[]).includes(value);

// ── 评分 ──

export const LOW_SCORE_THRESHOLD = 60;

export const SCORE_DIMENSIONS = [
  'faithfulness',
  'relevance',
  'completeness',
  'clarity',
] as const;
export type ScoreDimension = (typeof SCORE_DIMENSIONS)[number];

export const SCORE_DIMENSION_LABELS: Record<ScoreDimension, string> = {
  faithfulness: '依据忠实度',
  relevance: '相关度',
  completeness: '完整性',
  clarity: '清晰度',
};

export interface ScoreBreakdown {
  faithfulness: number;
  relevance: number;
  completeness: number;
  clarity: number;
}

export const OPTIMIZATION_DRAFT_STATUSES = ['pending', 'adopted', 'rejected'] as const;
export type OptimizationDraftStatus = (typeof OPTIMIZATION_DRAFT_STATUSES)[number];
export const isOptimizationDraftStatus = (
  value: string,
): value is OptimizationDraftStatus =>
  (OPTIMIZATION_DRAFT_STATUSES as readonly string[]).includes(value);
export const OPTIMIZATION_DRAFT_STATUS_LABELS: Record<OptimizationDraftStatus, string> = {
  pending: '待处理',
  adopted: '已采纳',
  rejected: '已忽略',
};

// ── 网页索引 ──

export interface PageIndexItem {
  url: string;
  title: string;
  sourceDomain: string;
  charCount: number;
  contentPreview: string;
  enabled: boolean;
  fetchedAt: string;
}

export interface PageDetail extends PageIndexItem {
  content: string;
}

export type PageListResult = PaginatedResult<PageIndexItem>;

export interface PageListQuery {
  page?: number;
  pageSize?: number;
  keyword?: string;
  domain?: string;
  enabled?: boolean;
}

export interface UpsertPageRequest {
  url: string;
  enabled?: boolean;
  refresh?: boolean;
}

// ── FAQ 库 ──

export const FAQ_STATUSES = ['pending', 'approved', 'rejected'] as const;
export type FaqStatus = (typeof FAQ_STATUSES)[number];
export const isFaqStatus = (value: string): value is FaqStatus =>
  (FAQ_STATUSES as readonly string[]).includes(value);
export const FAQ_STATUS_LABELS: Record<FaqStatus, string> = {
  pending: '待审核',
  approved: '已通过',
  rejected: '已驳回',
};

export const FAQ_REVIEW_ACTIONS = ['approve', 'reject'] as const;
export type FaqReviewAction = (typeof FAQ_REVIEW_ACTIONS)[number];

export interface FaqItem {
  id: string;
  question: string;
  keywords: string;
  answer: string;
  sourceSessionId: string | null;
  status: FaqStatus;
  reviewNote: string | null;
  reviewedAt: string | null;
  reviewedBy: string | null;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
  /** 该回答与资料库冲突、待人工确认的项数 */
  conflictCount: number;
}

export type FaqListResult = PaginatedResult<FaqItem>;

export interface FaqListQuery {
  page?: number;
  pageSize?: number;
  status?: FaqStatus;
  keyword?: string;
}

export interface CreateFaqRequest {
  question: string;
  keywords: string;
  answer: string;
  sourceSessionId?: string;
}

export interface UpdateFaqRequest {
  question?: string;
  keywords?: string;
  answer?: string;
}

export interface ReviewFaqRequest {
  action: FaqReviewAction;
  note?: string;
}

export interface FaqSourceResult {
  sessionId: string;
  items: QaHistoryItem[];
}

// ── FAQ 草稿（高置信度回答自动生成，人工审核后才写入 faq_items）──

/** 草稿只有待审核态；审核通过写入 FAQ 库，丢弃则直接删除记录 */
export const FAQ_DRAFT_STATUSES = ['pending'] as const;
export type FaqDraftStatus = (typeof FAQ_DRAFT_STATUSES)[number];
export const FAQ_DRAFT_STATUS_LABELS: Record<FaqDraftStatus, string> = {
  pending: '待审核',
};

export interface FaqDraft {
  id: string;
  question: string;
  answer: string;
  confidence: ConfidenceLevel;
  questionType: VerificationQuestionType;
  evidence: EvidenceItem[];
  status: FaqDraftStatus;
  sourceSessionId: string | null;
  sourceHistoryId: string | null;
  createdAt: string;
}

export type FaqDraftListResult = PaginatedResult<FaqDraft>;

export interface UpdateFaqDraftRequest {
  question?: string;
  answer?: string;
}

export interface ApproveFaqDraftResult {
  faqId: string;
}

// ── 材料 ──

export interface Material {
  id: string;
  title: string;
  sourceType: MaterialSourceType;
  sourceUrl: string | null;
  fileStorageUrl: string | null;
  fileType: FileType;
  status: MaterialStatus;
  chunkCount: number;
  charCount: number;
  errorMessage: string | null;
  tags: string[];
  metadata: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export const CHUNK_GRANULARITIES = ['document', 'section', 'legacy'] as const;
export type ChunkGranularity = (typeof CHUNK_GRANULARITIES)[number];
export const isChunkGranularity = (value: string): value is ChunkGranularity =>
  (CHUNK_GRANULARITIES as readonly string[]).includes(value);
export const CHUNK_GRANULARITY_LABELS: Record<ChunkGranularity, string> = {
  document: '整篇',
  section: '章节',
  legacy: '历史小节',
};

export interface Chunk {
  id: string;
  materialId: string;
  chunkIndex: number;
  content: string;
  contentSeg: string;
  tokenCount: number;
  sectionTitle: string | null;
  pageNumber: number | null;
  granularity: ChunkGranularity;
  metadata: Record<string, unknown>;
}

export interface PaginatedResult<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export type MaterialListResult = PaginatedResult<Material>;
export type ChunkListResult = PaginatedResult<Chunk>;

export interface MaterialListQuery {
  page?: number;
  pageSize?: number;
  status?: MaterialStatus;
  sourceType?: MaterialSourceType;
  search?: string;
}

/** 文件已由前端上传到应用存储，后端按 filePath 解析 */
export interface CreateFileMaterialRequest {
  fileName: string;
  title?: string;
  bucketId: string;
  filePath: string;
  downloadUrl: string;
  fileSize?: number;
  tags?: string[];
}

export interface CreateLinkMaterialRequest {
  url: string;
  title?: string;
  tags?: string[];
}

// ── 问答 ──

export interface ChatImageInput {
  /** 图片访问链接，仅用于记录与展示，可空 */
  url: string | null;
  /** 前端对图片的识别结果，服务端用于识别产品型号并拼进提示词 */
  description: string;
}

export interface ChatRequest {
  question: string;
  sessionId?: string;
  channel?: ChatChannel;
  /** 从历史记录继续提问时带入的前文对话，拼在检索上下文前 */
  historyText?: string;
  /** 客户随问题发来的图片及其识别结果（问答页上传 / 粘贴图片） */
  image?: ChatImageInput;
}

export interface SourceReference {
  chunkId: string;
  materialId: string;
  materialTitle: string;
  content: string;
  sectionTitle: string | null;
  pageNumber: number | null;
  relevanceScore: number;
  granularity: ChunkGranularity;
  /** 内容超出单条预算、按命中位置截取过窗口 */
  truncated: boolean;
  /** 脚注引用的行号（章节内行号，服务端按答案命中位置计算） */
  lineNumber: number | null;
  /** 该来源规格来自同平台型号（型号继承回退），值为被替代的原始型号名 */
  inheritedFrom?: string | null;
}

export interface WebPageReference {
  url: string;
  title: string;
  charCount: number;
  fromCache: boolean;
}

export interface SearchReference {
  index: number;
  title: string;
  url: string;
  snippet: string;
}

export const SEARCH_SKIPPED_REASONS = [
  'disabled',
  'no-key',
  'adapter-question',
  'failed',
  'no-result',
] as const;

export type SearchSkippedReason = (typeof SEARCH_SKIPPED_REASONS)[number];

export const SEARCH_SKIPPED_REASON_LABELS: Record<SearchSkippedReason, string> = {
  disabled: '联网搜索已关闭',
  'no-key': '未配置搜索 API Key',
  'adapter-question': '适配/兼容类问题不联网推断',
  failed: '联网搜索失败',
  'no-result': '联网搜索无结果',
};

export interface WebSearchInfo {
  provider: string;
  query: string;
  results: SearchReference[];
  skippedReason: SearchSkippedReason | null;
}

// ── 回答验证信息（验证优先流程）──

/** theory：可基于资料、推理与联网资料分析；compatibility：必须有实际支持数据，禁止联网推断 */
export const VERIFICATION_QUESTION_TYPES = ['theory', 'compatibility'] as const;
export type VerificationQuestionType = (typeof VERIFICATION_QUESTION_TYPES)[number];
export const VERIFICATION_QUESTION_TYPE_LABELS: Record<VerificationQuestionType, string> = {
  theory: '理论分析类',
  compatibility: '适配验证类',
};
export const isVerificationQuestionType = (
  value: string,
): value is VerificationQuestionType =>
  (VERIFICATION_QUESTION_TYPES as readonly string[]).includes(value);

export const CONFIDENCE_LEVELS = ['high', 'medium', 'low', 'none'] as const;
export type ConfidenceLevel = (typeof CONFIDENCE_LEVELS)[number];
export const CONFIDENCE_LEVEL_LABELS: Record<ConfidenceLevel, string> = {
  high: '高',
  medium: '中',
  low: '低',
  none: '无已验证数据',
};
export const isConfidenceLevel = (value: string): value is ConfidenceLevel =>
  (CONFIDENCE_LEVELS as readonly string[]).includes(value);

export const EVIDENCE_KINDS = ['kb', 'web', 'search', 'faq'] as const;
export type EvidenceKind = (typeof EVIDENCE_KINDS)[number];
export const EVIDENCE_KIND_LABELS: Record<EvidenceKind, string> = {
  kb: '知识库',
  web: '网页',
  search: '联网搜索',
  faq: 'FAQ库',
};

export interface EvidenceItem {
  kind: EvidenceKind;
  /** 文档名 / 网页标题 / 搜索结果标题 / FAQ 标准问题 */
  label: string;
  /** 可追溯链接，知识库与 FAQ 为 null */
  ref: string | null;
}

export const GUARDRAIL_REASONS = [
  'none',
  'no-kb-data',
  'compatibility-blocked',
  'search-unavailable',
  'policy-redirect',
] as const;
export type GuardrailReason = (typeof GUARDRAIL_REASONS)[number];
export const GUARDRAIL_REASON_LABELS: Record<GuardrailReason, string> = {
  none: '',
  'no-kb-data': '知识库与网页均无依据',
  'compatibility-blocked': '适配类问题缺少实测数据',
  'search-unavailable': '联网搜索不可用，无法交叉验证',
  'policy-redirect': '按业务流程转对应负责人',
};

export interface SourceConflict {
  /** 冲突字段名，如「网口数量」 */
  field: string;
  /** 各来源给出的值 */
  values: { label: string; value: string }[];
}

export interface VerificationInfo {
  questionType: VerificationQuestionType;
  confidence: ConfidenceLevel;
  evidence: EvidenceItem[];
  guardrail: GuardrailReason;
  /** 规格/参数/表格类问题：答案必须逐字摘录原文数值与单位 */
  verbatim: boolean;
  /** 多来源互相矛盾的字段，非空时置信度降为 low */
  conflicts: SourceConflict[];
}

// ── 回答流水线阶段（可观测）──

export const ANSWER_STAGE_KEYS = ['classify', 'retrieve', 'web-search', 'assemble'] as const;
export type AnswerStageKey = (typeof ANSWER_STAGE_KEYS)[number];
export const ANSWER_STAGE_LABELS: Record<AnswerStageKey, string> = {
  classify: '1 问题分类',
  retrieve: '2 检索知识库',
  'web-search': '3 联网搜索',
  assemble: '4 装配回答',
};

export const ANSWER_STAGE_STATUSES = ['success', 'failed', 'skipped'] as const;
export type AnswerStageStatus = (typeof ANSWER_STAGE_STATUSES)[number];
export const ANSWER_STAGE_STATUS_LABELS: Record<AnswerStageStatus, string> = {
  success: '完成',
  failed: '失败',
  skipped: '跳过',
};

export interface AnswerStageTrace {
  key: AnswerStageKey;
  label: string;
  status: AnswerStageStatus;
  durationMs: number;
  /** 阶段结果摘要，如「知识库 3 条（最高 0.82）」 */
  detail: string;
  /** 仅 failed 时给出错误信息 */
  error: string | null;
}

/** policy：按业务规则直接引导（售后 / 认证文件 / 非支持产品线），未走知识库检索 */
export type AnswerSource = 'faq' | 'rag' | 'policy' | 'wiki_flash';

export interface FaqMatchInfo {
  faqId: string;
  question: string;
  score: number;
}

// ── SKU 与产品映射 ──

export const PRODUCT_DOC_KINDS = ['datasheet', 'model', 'wiki', 'manual', 'other'] as const;
export type ProductDocKind = (typeof PRODUCT_DOC_KINDS)[number];

export const PRODUCT_DOC_KIND_LABELS: Record<ProductDocKind, string> = {
  datasheet: '数据手册',
  model: '3D 模型（STEP/STP）',
  wiki: 'Wiki',
  manual: '用户手册',
  other: '其他文档',
};

export interface ProductDocument {
  title: string;
  url: string;
  kind: ProductDocKind;
}

export const PRODUCT_CATEGORIES = ['whole', 'board', 'accessory'] as const;
export type ProductCategory = (typeof PRODUCT_CATEGORIES)[number];
export const isProductCategory = (v: string): v is ProductCategory =>
  (PRODUCT_CATEGORIES as readonly string[]).includes(v);
export const PRODUCT_CATEGORY_LABELS: Record<ProductCategory, string> = {
  whole: '整机',
  board: '载板',
  accessory: '配件 / 原厂套件',
};

export interface SkuProduct {
  sku: string;
  productName: string;
  productUrl: string | null;
  productLine: string | null;
  productStage: string | null;
  team: string | null;
  statusNote: string | null;
  wikiUrl: string | null;
  productCategory: ProductCategory;
  updatedAt: string;
}

export interface ProductFlashInfo {
  sourceKey: string;
  productLabel: string;
  flashScript: string | null;
  flashImage: string | null;
  jetpackVersion: string | null;
  l4tVersion: string | null;
  imageDate: string | null;
  currentStatus: string | null;
  pcbaCode: string | null;
  pcbaBoard: string | null;
  /** name=产品名匹配，pcba=PCBA 品号展开，custom=客户定制，unmatched=未匹配 */
  matchKind: string;
  matchConfidence: 'high' | 'medium' | 'low';
  customized: boolean;
}

export interface ChatProductInfo {
  sku: string;
  productName: string;
  productUrl: string | null;
  wikiUrl: string | null;
  productStage: string | null;
  /** 产品类别：整机 / 载板 / 配件（配件与原厂套件无出厂整机镜像） */
  productCategory: ProductCategory;
  /** 从商详页 / wiki 解析到的文档链接（数据手册、用户手册等） */
  documents: ProductDocument[];
  /** 本次是否真的去抓取了页面（命中缓存时为 false） */
  documentsFetched: boolean;
  /** 出厂烧录配置（镜像包 / JetPack 版本 / 烧录脚本 / PCBA 品号） */
  flashes: ProductFlashInfo[];
}

export interface SkuListQuery {
  keyword?: string;
  category?: ProductCategory;
  page?: number;
  pageSize?: number;
}

export type SkuListResult = PaginatedResult<SkuProduct>;

export interface SkuImportRow {
  sku: string;
  productName: string;
  productUrl?: string;
  productLine?: string;
  productStage?: string;
  team?: string;
  statusNote?: string;
}

export interface SkuImportRequest {
  rows: SkuImportRow[];
}

export interface SkuImportResult {
  received: number;
  inserted: number;
  updated: number;
}

/** 选型指南页面命中结果（产品 / 相机 / 配件三份固定 wiki 选型指南） */
export interface SelectionGuideReference {
  url: string;
  title: string;
  /** 命中片段：表头 + 相关数据行，或命中段落 */
  snippet: string;
  /** 命中的数据行数 */
  matchedLines: number;
  fromCache: boolean;
}

/** 产品 wiki「Flash JetPack」表格里的一个版本 */
export interface JetpackFlashVersion {
  /** JetPack 版本，如 6.2 / 5.1.3 */
  version: string;
  /** 该版本在 wiki 表格里列出的模组（如 Orin Nano 8GB） */
  modules: string[];
}

/** 从产品 wiki 的 Flash JetPack 章节解析出的刷写支持结论 */
export interface JetpackFlashSupport {
  /** 用户问的 JetPack 版本 */
  askedVersion: string;
  /** 产品名里识别到的模组（如 Orin Nano 8GB），未识别为 null */
  module: string | null;
  /** wiki 版本表里是否存在该版本（且模组匹配） */
  supported: boolean;
  /** wiki 表格列出的全部版本 */
  availableVersions: string[];
  /** wiki 表格结构（版本 → 模组） */
  versions: JetpackFlashVersion[];
  /** 依据的 wiki 页面 */
  wikiUrl: string;
  wikiTitle: string;
  /** 命中的章节标题 */
  sectionTitle: string;
  /** 判定依据的表格行原文 */
  evidence: string[];
}

/** 多轮追问时把「它 / 这个 / 那还有呢」这类问题还原为独立问题的结果 */
export interface ContextResolution {
  /** 是否结合了同一会话的上文；为 false 时问题按原样独立处理 */
  usedContext: boolean;
  /** 实际用于检索、FAQ 命中与生成的独立问题；未改写时等于用户原问题 */
  standaloneQuestion: string;
  /** 从上文继承的关键实体（型号 / SKU / 产品名），未继承时为空数组 */
  referencedTopics: string[];
  /** 判定与改写依据，便于排查（如「含代词：它」） */
  reason: string;
}

export interface ChatResponse {
  historyId: string;
  answer: string;
  sources: SourceReference[];
  webPages: WebPageReference[];
  /** 选型类问题自动检索的产品 / 相机 / 配件三份选型指南 */
  selectionGuides: SelectionGuideReference[];
  webSearch: WebSearchInfo | null;
  isGrounded: boolean;
  relevanceScore: number;
  sessionId: string;
  answerSource: AnswerSource;
  faqMatch: FaqMatchInfo | null;
  verification: VerificationInfo;
  trace: AnswerStageTrace[];
  /** 问题中出现 SKU 并匹配到产品时返回，前端展示产品卡片 */
  product: ChatProductInfo | null;
  /** 多轮追问的上下文消解结果，前端展示「已结合上文理解为」 */
  contextResolution: ContextResolution;
  /** 问「能不能刷成某个 JetPack 版本」时，按产品 wiki 刷写章节解析出的结论 */
  jetpackFlash: JetpackFlashSupport | null;
  /** 资料类问题命中的型号与文件链接，页面直接展示，不依赖模型抄写 */
  docLinks: AiContextDocLink[];
  /** 本轮注入上下文的产品资料，供保存记录与出方案携带 */
  presalesDocs: AiContextDoc[];
}

export interface QaHistoryItem {
  id: string;
  question: string;
  answer: string;
  sourceTitles: string[];
  isGrounded: boolean;
  relevanceScore: number;
  feedback: FeedbackType | null;
  score: number;
  scoreBreakdown: ScoreBreakdown | null;
  scoreUpdatedAt: string | null;
  answerConfidence: ConfidenceLevel | null;
  guardrail: GuardrailReason | null;
  questionType: VerificationQuestionType | null;
  correction: string | null;
  sessionId: string;
  createdAt: string;
}

export type QaHistoryListResult = PaginatedResult<QaHistoryItem>;
export type LowScoreQaListResult = PaginatedResult<QaHistoryItem>;

export interface QaHistoryQuery {
  page?: number;
  pageSize?: number;
  sessionId?: string;
}

export interface FeedbackRequest {
  id: string;
  feedback: FeedbackType;
  /** 用户给出的正确说法，用于生成待审 FAQ 草稿 */
  correction?: string;
}

export interface FeedbackResult {
  success: true;
  score: number;
  scoreBreakdown: ScoreBreakdown | null;
  /** 纠正文本已落库并生成待审草稿 */
  correctionApplied: boolean;
  draftId: string | null;
  /** 被标记为疑似问题的来源条数 */
  flaggedSources: number;
}

export interface LowScoreQaQuery {
  page?: number;
  pageSize?: number;
  threshold?: number;
}

export const QA_FEEDBACK_FILTERS = ['positive', 'negative', 'none'] as const;
export type QaFeedbackFilter = (typeof QA_FEEDBACK_FILTERS)[number];
export const QA_FEEDBACK_FILTER_LABELS: Record<QaFeedbackFilter, string> = {
  positive: '已点赞',
  negative: '已点踩',
  none: '未反馈',
};

export interface QaFeedbackQuery {
  page?: number;
  pageSize?: number;
  feedback?: QaFeedbackFilter;
}

export type QaFeedbackListResult = PaginatedResult<QaHistoryItem>;

// ── 优化草稿 ──

export interface OptimizationDraftScoreData {
  score: number;
  breakdown: ScoreBreakdown;
}

export interface OptimizationDraft {
  id: string;
  question: string;
  standardAnswer: string;
  reason: string | null;
  sourceMaterialIds: string[];
  sourceQaIds: string[];
  scoreData: OptimizationDraftScoreData | null;
  status: OptimizationDraftStatus;
  relMaterialId: string | null;
  createdAt: string;
  updatedAt: string;
}

export type OptimizationDraftListResult = PaginatedResult<OptimizationDraft>;

export interface OptimizationDraftQuery {
  page?: number;
  pageSize?: number;
  status?: OptimizationDraftStatus;
}

export interface CreateDraftRequest {
  qaId: string;
}

export interface CreateDraftResult {
  draft: OptimizationDraft;
  answerSource: 'ai' | 'fallback';
}

export interface UpdateDraftRequest {
  standardAnswer?: string;
  reason?: string;
  status?: OptimizationDraftStatus;
}

export interface AdoptDraftResult {
  draftId: string;
  qaId: string;
  score: number;
  scoreBreakdown: ScoreBreakdown;
}

export interface RecalculateResult {
  updated: number;
}

// ── 疑似来源（被点踩/纠正的回答涉及的知识库来源）──

export interface SuspectSource {
  chunkId: string;
  materialId: string;
  materialTitle: string;
  sectionTitle: string | null;
  reason: string;
  flaggedAt: string;
  /** 累计被标记次数 */
  flagCount: number;
}

export type SuspectSourceListResult = PaginatedResult<SuspectSource>;

export interface SuspectSourceQuery {
  page?: number;
  pageSize?: number;
}

// ── 质量缺口（低置信度 / 重复检索失败的提问聚合）──

export const QUALITY_GAP_TYPES = ['low-confidence', 'no-evidence', 'negative'] as const;
export type QualityGapType = (typeof QUALITY_GAP_TYPES)[number];
export const QUALITY_GAP_TYPE_LABELS: Record<QualityGapType, string> = {
  'low-confidence': '低置信度',
  'no-evidence': '无依据',
  negative: '被点踩',
};

export interface QualityGapItem {
  /** 归一后的提问文本 */
  question: string;
  /** 出现总次数 */
  occurrences: number;
  lowConfidenceCount: number;
  noEvidenceCount: number;
  negativeCount: number;
  lastAskedAt: string;
  /** 命中最多的来源文档标题，用于判断该补/修哪份材料 */
  topMaterialTitle: string | null;
}

export type QualityGapListResult = PaginatedResult<QualityGapItem>;

export interface QualityGapQuery {
  page?: number;
  pageSize?: number;
  /** 只保留存在该问题的提问 */
  type?: QualityGapType;
}

// ── 黄金回归集 ──

export const GOLDEN_QA_CATEGORIES = ['spec', 'theory', 'compatibility'] as const;
export type GoldenQaCategory = (typeof GOLDEN_QA_CATEGORIES)[number];
export const isGoldenQaCategory = (value: string): value is GoldenQaCategory =>
  (GOLDEN_QA_CATEGORIES as readonly string[]).includes(value);
export const GOLDEN_QA_CATEGORY_LABELS: Record<GoldenQaCategory, string> = {
  spec: '规格参数',
  theory: '理论分析',
  compatibility: '适配验证',
};

export interface GoldenQaCase {
  id: string;
  question: string;
  category: GoldenQaCategory;
  /** 期望命中的来源文档标题关键字 */
  expectedMaterialKeyword: string | null;
  /** 答案必须逐字出现的片段 */
  expectedKeywords: string[];
  /** 人工可读的验收标准 */
  acceptance: string;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export type GoldenQaCaseListResult = PaginatedResult<GoldenQaCase>;

export interface GoldenQaCaseQuery {
  page?: number;
  pageSize?: number;
  enabled?: boolean;
}

export interface CreateGoldenQaCaseRequest {
  question: string;
  category: GoldenQaCategory;
  expectedMaterialKeyword?: string;
  expectedKeywords?: string[];
  acceptance?: string;
  enabled?: boolean;
}

export interface UpdateGoldenQaCaseRequest {
  question?: string;
  category?: GoldenQaCategory;
  expectedMaterialKeyword?: string;
  expectedKeywords?: string[];
  acceptance?: string;
  enabled?: boolean;
}

export interface GoldenQaRunItem {
  caseId: string;
  question: string;
  passed: boolean;
  /** 断言明细：期望命中来源 / 期望关键词 / 实际置信度 */
  detail: string;
  answerExcerpt: string;
  matchedTitles: string[];
  confidence: string | null;
  durationMs: number;
}

export interface GoldenQaRunResult {
  runId: string;
  total: number;
  passed: number;
  failed: number;
  items: GoldenQaRunItem[];
}

export interface GoldenQaRunHistoryItem {
  runId: string;
  createdAt: string;
  total: number;
  passed: number;
}

export type GoldenQaRunHistoryListResult = PaginatedResult<GoldenQaRunHistoryItem>;

// ── 章节向量回填流水线 ──

export interface EmbeddingProgress {
  /** 可嵌入章节总数（有正文的章节） */
  total: number;
  /** 已生成向量的章节数 */
  done: number;
  /** 失败登记表中的章节数（待退避后重试） */
  failed: number;
  /** 尚未处理且不在失败登记中的章节数 */
  pending: number;
  /** 失败登记中最新的错误信息，用于区分形态问题与限流 */
  lastError: string | null;
}

export interface EmbeddingRunResult extends EmbeddingProgress {
  /** 本轮新生成向量的章节数 */
  embedded: number;
  /** 本轮新增失败登记数 */
  failedThisRound: number;
  /** 本轮实际执行的批次轮数 */
  attempts: number;
}

// ── 型号继承关系（来源：Seeed wiki 产品卡片结构，人工审核后生效）──

export const MODEL_RELATION_TYPES = ['sibling', 'same_platform'] as const;
export type ModelRelationType = (typeof MODEL_RELATION_TYPES)[number];
export const MODEL_RELATION_TYPE_LABELS: Record<ModelRelationType, string> = {
  sibling: '同卡并列（同系列同载板）',
  same_platform: '同详情页（同硬件平台）',
};

export const MODEL_RELATION_STATUSES = ['pending', 'approved', 'rejected'] as const;
export type ModelRelationStatus = (typeof MODEL_RELATION_STATUSES)[number];
export const MODEL_RELATION_STATUS_LABELS: Record<ModelRelationStatus, string> = {
  pending: '待审核',
  approved: '已通过',
  rejected: '已驳回',
};

export const MODEL_RELATION_CONFIDENCES = ['high', 'medium'] as const;
export type ModelRelationConfidence = (typeof MODEL_RELATION_CONFIDENCES)[number];
export const MODEL_RELATION_CONFIDENCE_LABELS: Record<ModelRelationConfidence, string> = {
  high: '高',
  medium: '中',
};

export interface ModelRelation {
  id: string;
  /** 发起继承的型号（如 reComputer J4011） */
  modelName: string;
  /** 提供硬件规格的型号（如 reComputer J4011B） */
  inheritedModel: string;
  relationType: ModelRelationType;
  confidence: ModelRelationConfidence;
  category: string;
  /** 原始卡片名，作为关系证据 */
  evidence: string;
  /** 产品详情页链接 */
  sourceUrl: string;
  /** wiki 汇总页链接 */
  pageUrl: string;
  status: ModelRelationStatus;
  reviewNote: string | null;
  reviewedAt: string | null;
  reviewedBy: string | null;
  createdAt: string;
}

export interface ModelRelationListResponse {
  items: ModelRelation[];
  total: number;
  page: number;
  pageSize: number;
}

/** wiki 卡片：产品名（可含多个型号，用 / 分隔）+ 指向的产品详情页 */
export interface WikiCardInput {
  category: string;
  name: string;
  detailUrl: string;
}

export interface ImportModelRelationsRequest {
  pageUrl: string;
  cards: WikiCardInput[];
}

export interface ImportModelRelationsResponse {
  cards: number;
  models: number;
  pairs: number;
  created: number;
  updated: number;
  /** 已审核（通过/驳回）的关系保持不变的数量 */
  keptReviewed: number;
}

export const MODEL_RELATION_REVIEW_ACTIONS = ['approve', 'reject'] as const;
export type ModelRelationReviewAction =
  (typeof MODEL_RELATION_REVIEW_ACTIONS)[number];

export interface ReviewModelRelationsRequest {
  ids: string[];
  action: ModelRelationReviewAction;
  note?: string;
}

export interface ReviewModelRelationsResponse {
  updated: number;
}

// ── 产品参数对比矩阵 ──

export const MATRIX_TABLE_KEYS = ['whole', 'board', 'module'] as const;
export type MatrixTableKey = (typeof MATRIX_TABLE_KEYS)[number];

export const MATRIX_TABLE_LABELS: Record<MatrixTableKey, string> = {
  whole: '整机',
  board: '载板',
  module: '模组',
};

export const isMatrixTableKey = (value: string): value is MatrixTableKey =>
  (MATRIX_TABLE_KEYS as readonly string[]).includes(value);

/** 一个产品列里可能挂多个 SKU 变体（如 J4011 列内同时有 J4012） */
export interface MatrixModelVariant {
  sku: string;
  name: string;
}

export interface MatrixModel {
  productKey: string;
  tableKey: MatrixTableKey;
  series: string | null;
  model: string;
  skus: string[];
  variants: MatrixModelVariant[];
  sortOrder: number;
}

export interface MatrixParamKey {
  groupName: string;
  paramName: string;
  sortOrder: number;
}

export interface MatrixCell {
  productKey: string;
  groupName: string;
  paramName: string;
  value: string;
}

/** 矩阵中无值的单元格表示不具备该接口 / 功能，不返回 cell */
export interface MatrixTableData {
  tableKey: MatrixTableKey;
  models: MatrixModel[];
  paramKeys: MatrixParamKey[];
  cells: MatrixCell[];
}

export interface MatrixQuery {
  tableKey?: MatrixTableKey;
  keyword?: string;
}

// ---- 资料一致性检查 ----

export const CONSISTENCY_ISSUE_KINDS = ['conflict', 'missing'] as const;
export type ConsistencyIssueKind = (typeof CONSISTENCY_ISSUE_KINDS)[number];
export const isConsistencyIssueKind = (v: string): v is ConsistencyIssueKind =>
  (CONSISTENCY_ISSUE_KINDS as readonly string[]).includes(v);
export const CONSISTENCY_ISSUE_KIND_LABELS: Record<
  ConsistencyIssueKind,
  string
> = {
  conflict: '数据冲突',
  missing: '资料缺失',
};

export const CONSISTENCY_ISSUE_STATUSES = [
  'pending',
  'applied',
  'ignored',
  'auto_filled',
] as const;
export type ConsistencyIssueStatus =
  (typeof CONSISTENCY_ISSUE_STATUSES)[number];
export const isConsistencyIssueStatus = (
  v: string,
): v is ConsistencyIssueStatus =>
  (CONSISTENCY_ISSUE_STATUSES as readonly string[]).includes(v);
export const CONSISTENCY_ISSUE_STATUS_LABELS: Record<
  ConsistencyIssueStatus,
  string
> = {
  pending: '待确认',
  applied: '已按来源更新',
  ignored: '保留资料值',
  auto_filled: '已自动补充',
};

export const CONSISTENCY_SOURCE_TYPES = [
  'sheet',
  'matrix',
  'flash',
  'doc',
  'faq',
] as const;
export type ConsistencySourceType = (typeof CONSISTENCY_SOURCE_TYPES)[number];
export const isConsistencySourceType = (
  v: string,
): v is ConsistencySourceType =>
  (CONSISTENCY_SOURCE_TYPES as readonly string[]).includes(v);
export const CONSISTENCY_SOURCE_LABELS: Record<ConsistencySourceType, string> =
  {
    sheet: '商详页',
    matrix: '参数对比表',
    flash: '固件看板',
    doc: '资料库',
    faq: 'FAQ 回答',
  };

/** 被核对的文本来源：资料库资料参数，或 FAQ 库收录的回答 */
export const CONSISTENCY_ORIGINS = ['doc', 'faq'] as const;
export type ConsistencyOrigin = (typeof CONSISTENCY_ORIGINS)[number];
export const isConsistencyOrigin = (v: string): v is ConsistencyOrigin =>
  (CONSISTENCY_ORIGINS as readonly string[]).includes(v);
export const CONSISTENCY_ORIGIN_LABELS: Record<ConsistencyOrigin, string> = {
  doc: '资料库',
  faq: 'FAQ 库',
};

/** 一处待处理/已处理的一致性问题；docValue 为资料库现有值，sourceValue 为官方来源值 */
export interface ConsistencyIssue {
  id: string;
  sku: string | null;
  productName: string;
  productUrl: string | null;
  kind: ConsistencyIssueKind;
  /** doc：资料库资料与官方来源对比；faq：FAQ 回答与资料库对比 */
  origin: ConsistencyOrigin;
  faqId: string | null;
  faqQuestion: string | null;
  paramName: string;
  docId: string | null;
  docName: string | null;
  docValue: string | null;
  docLocation: string | null;
  sourceType: ConsistencySourceType;
  sourceValue: string | null;
  sourceLocation: string | null;
  sourceUrl: string | null;
  status: ConsistencyIssueStatus;
  checkedAt: string;
  resolvedAt: string | null;
  resolvedBy: string | null;
}

export interface ConsistencySummary {
  /** 待人工确认的冲突数（预警依据） */
  pendingConflicts: number;
  /** 其中来自 FAQ 库回答的冲突数 */
  pendingFaqConflicts: number;
  /** 近 7 天自动补充进资料库的参数数 */
  autoFilled: number;
  lastCheckedAt: string | null;
}

export interface ConsistencyIssueListQuery {
  status?: ConsistencyIssueStatus;
  origin?: ConsistencyOrigin;
  keyword?: string;
  page?: number;
  pageSize?: number;
}

export interface ConsistencyIssueListResponse {
  items: ConsistencyIssue[];
  total: number;
  page: number;
  pageSize: number;
}

/** 可发起检测的产品：参数对比表产品列与已录入资料的产品 */
export interface ConsistencyCandidate {
  sku: string | null;
  productName: string;
  productUrl: string | null;
  docCount: number;
  source: 'matrix' | 'doc';
}

export interface ConsistencyCheckRequest {
  sku?: string;
  productName?: string;
  productUrl?: string;
}

export interface ConsistencyCheckResult {
  productName: string;
  sku: string | null;
  conflicts: ConsistencyIssue[];
  missing: ConsistencyIssue[];
  autoFilled: number;
  /** 实际参与比对的来源，如「商详页」「参数对比表」 */
  checkedSources: string[];
  docIds: string[];
  note: string | null;
}

export interface FaqConflictCheckRequest {
  /** 不传时检测最近收录的 FAQ（上限 20 条） */
  faqId?: string;
}

export interface FaqConflictCheckResult {
  /** 实际完成比对的 FAQ 数 */
  checked: number;
  /** 本轮检测出的冲突 */
  conflicts: ConsistencyIssue[];
  /** 本轮按 FAQ 内容自动补进资料库的缺失参数条数 */
  autoFilled: number;
  /** 跳过原因说明，如「没有提到已录入资料的产品」 */
  skipped: string[];
}

export interface ResolveConsistencyIssueRequest {
  action: 'accept' | 'keep';
  /** 人工填写的值，不传则采用来源值 */
  value?: string;
}

export const BOARD_FILE_CATEGORIES = [
  'schematic',
  '3d',
  'layout',
  'datasheet',
  'mechanical',
  'manual',
  'certificate',
  'firmware',
  'readme',
  'other',
] as const;

export type BoardFileCategory = (typeof BOARD_FILE_CATEGORIES)[number];

export const isBoardFileCategory = (
  value: string,
): value is BoardFileCategory =>
  (BOARD_FILE_CATEGORIES as readonly string[]).includes(value);

export const BOARD_FILE_CATEGORY_LABELS: Record<BoardFileCategory, string> = {
  schematic: '原理图',
  '3d': '3D 模型',
  layout: 'PCB 工程',
  datasheet: '数据表',
  mechanical: '结构图',
  manual: '手册',
  certificate: '认证',
  firmware: '固件',
  readme: '说明',
  other: '其它',
};

/** OSHW-Jetson-Series 仓库里的一个载板文件 */
export interface BoardRepoFile {
  id: string;
  /** 载板目录名，如 reComputer Super J401 */
  board: string;
  /** computer=reComputer 载板，server=reServer 载板 */
  carrierGroup: string;
  category: BoardFileCategory;
  fileName: string;
  ext: string;
  /** 文件名里的 SKU，可精准关联到产品 */
  sku: string | null;
  url: string;
  downloadUrl: string | null;
}

export interface BoardLibraryQuery {
  keyword?: string;
  board?: string;
  category?: BoardFileCategory;
  page?: number;
  pageSize?: number;
}

export interface BoardLibraryBoardOption {
  board: string;
  carrierGroup: string;
  count: number;
}

export interface BoardLibraryCategoryOption {
  category: BoardFileCategory;
  label: string;
  count: number;
}

export interface BoardLibraryResponse {
  items: BoardRepoFile[];
  total: number;
  page: number;
  pageSize: number;
  boards: BoardLibraryBoardOption[];
  categories: BoardLibraryCategoryOption[];
  /** 最近一次同步时间，未同步过为 null */
  syncedAt: string | null;
}

export interface BoardLibrarySyncResult {
  total: number;
  inserted: number;
  updated: number;
  removed: number;
}

/** 候选型号的来源：参数对比表缺 SKU、资料库型号、FAQ 回答里提到的型号 */
export const CATALOG_CANDIDATE_SOURCES = ['matrix', 'doc', 'faq'] as const;
export type CatalogCandidateSource =
  (typeof CATALOG_CANDIDATE_SOURCES)[number];
export const CATALOG_CANDIDATE_SOURCE_LABELS: Record<
  CatalogCandidateSource,
  string
> = {
  matrix: '参数对比表',
  doc: '资料库',
  faq: 'FAQ 库',
};

export const CATALOG_CANDIDATE_STATUSES = [
  'pending',
  'approved',
  'rejected',
] as const;
export type CatalogCandidateStatus =
  (typeof CATALOG_CANDIDATE_STATUSES)[number];
export const isCatalogCandidateStatus = (
  v: string,
): v is CatalogCandidateStatus =>
  (CATALOG_CANDIDATE_STATUSES as readonly string[]).includes(v);
export const CATALOG_CANDIDATE_STATUS_LABELS: Record<
  CatalogCandidateStatus,
  string
> = {
  pending: '待确认',
  approved: '已入库',
  rejected: '已忽略',
};

/** 产品对账差异：matrix_only 参数对比表有 SKU 而目录缺；sku_only 目录有型号而矩阵未覆盖 */
export const CATALOG_DIFF_KINDS = [
  'matrix_only',
  'sku_only',
  'relation_pending',
] as const;
export type CatalogDiffKind = (typeof CATALOG_DIFF_KINDS)[number];
export const CATALOG_DIFF_LABELS: Record<CatalogDiffKind, string> = {
  matrix_only: '参数对比表有、SKU 目录缺',
  sku_only: 'SKU 目录有、参数对比表未覆盖',
  relation_pending: '型号关系待确认',
};

export interface CatalogSummary {
  /** SKU 目录型号数 */
  skuCount: number;
  /** 参数对比表产品列数 */
  matrixModelCount: number;
  /** 型号关系待审核条目 */
  relationPending: number;
  /** 候选型号待确认条目 */
  candidatePending: number;
  /** 参数对比表有、SKU 目录缺的型号数 */
  matrixOnly: number;
  /** SKU 目录有、参数对比表未覆盖的型号数 */
  skuOnly: number;
  /** 最近一次从资料 / FAQ 识别新型号的时间 */
  lastScannedAt: string | null;
}

export interface CatalogDiffItem {
  kind: CatalogDiffKind;
  model: string;
  sku: string | null;
  productName: string | null;
  detail: string;
}

export interface CatalogCandidate {
  id: string;
  model: string;
  sku: string | null;
  productName: string | null;
  source: CatalogCandidateSource;
  sourceRefId: string | null;
  sourceExcerpt: string | null;
  hitCount: number;
  status: CatalogCandidateStatus;
  reviewNote: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CatalogAuditResponse {
  summary: CatalogSummary;
  diffs: CatalogDiffItem[];
  candidates: CatalogCandidate[];
}

export interface CatalogScanResult {
  scannedDocs: number;
  scannedFaqs: number;
  newCandidates: number;
  updatedCandidates: number;
}

export interface ApproveCatalogCandidateRequest {
  /** 入库 SKU，不传则采用候选记录的 SKU */
  sku?: string;
  productName?: string;
}

// ===================== 轻定制工作台 =====================

/** 配件条目的类型：可选配 / 随机标配 / 定制项 / 替代件 */
export const CUSTOM_ITEM_TYPES = [
  'optional',
  'included',
  'custom',
  'alternative',
] as const;
export type CustomItemType = (typeof CUSTOM_ITEM_TYPES)[number];
export const isCustomItemType = (value: string): value is CustomItemType =>
  (CUSTOM_ITEM_TYPES as readonly string[]).includes(value);
export const CUSTOM_ITEM_TYPE_LABELS: Record<CustomItemType, string> = {
  optional: '可选配',
  included: '随机标配',
  custom: '定制项',
  alternative: '替代件',
};

/** 配件类别 */
export const CUSTOM_CATEGORIES = [
  'wifi',
  'cellular',
  'storage',
  'camera',
  'io',
  'power',
  'cooling',
  'other',
] as const;
export type CustomCategory = (typeof CUSTOM_CATEGORIES)[number];
export const isCustomCategory = (value: string): value is CustomCategory =>
  (CUSTOM_CATEGORIES as readonly string[]).includes(value);
export const CUSTOM_CATEGORY_LABELS: Record<CustomCategory, string> = {
  wifi: 'Wi-Fi / 无线',
  cellular: '4G / 5G',
  storage: '存储',
  camera: '摄像头 / 视觉',
  io: '接口扩展',
  power: '供电 / 适配器',
  cooling: '散热',
  other: '其它',
};

/** 配件在目录中的状态 */
export const CUSTOM_ACCESSORY_STATUSES = ['active', 'archived'] as const;
export type CustomAccessoryStatus =
  (typeof CUSTOM_ACCESSORY_STATUSES)[number];

/** 配件候选的审核状态 */
export const CUSTOM_CANDIDATE_STATUSES = [
  'pending',
  'approved',
  'rejected',
] as const;
export type CustomCandidateStatus =
  (typeof CUSTOM_CANDIDATE_STATUSES)[number];
export const CUSTOM_CANDIDATE_STATUS_LABELS: Record<
  CustomCandidateStatus,
  string
> = {
  pending: '待审核',
  approved: '已入库',
  rejected: '已驳回',
};

/** 轻定制项目状态 */
export const CUSTOM_PROJECT_STATUSES = [
  'draft',
  'evaluating',
  'quoted',
  'transferred',
  'closed',
] as const;
export type CustomProjectStatus = (typeof CUSTOM_PROJECT_STATUSES)[number];
export const isCustomProjectStatus = (
  value: string,
): value is CustomProjectStatus =>
  (CUSTOM_PROJECT_STATUSES as readonly string[]).includes(value);
export const CUSTOM_PROJECT_STATUS_LABELS: Record<
  CustomProjectStatus,
  string
> = {
  draft: '草稿',
  evaluating: '评估中',
  quoted: '已报价',
  transferred: '已转研发',
  closed: '已关闭',
};

/** 项目条目类型 */
export const CUSTOM_PROJECT_ITEM_KINDS = ['product', 'accessory'] as const;
export type CustomProjectItemKind =
  (typeof CUSTOM_PROJECT_ITEM_KINDS)[number];
export const isCustomProjectItemKind = (
  value: string,
): value is CustomProjectItemKind =>
  (CUSTOM_PROJECT_ITEM_KINDS as readonly string[]).includes(value);
export const CUSTOM_PROJECT_ITEM_KIND_LABELS: Record<
  CustomProjectItemKind,
  string
> = {
  product: '产品',
  accessory: '配件',
};

/** 配件目录条目 */
export interface CustomAccessory {
  id: string;
  /** 适用主机型号，为空表示通用 */
  hostModel: string | null;
  hostSku: string | null;
  name: string;
  sku: string | null;
  productUrl: string | null;
  itemType: CustomItemType;
  category: CustomCategory;
  interfaceNote: string | null;
  specNote: string | null;
  applicableNote: string | null;
  sourceUrl: string | null;
  sourceNote: string | null;
  status: CustomAccessoryStatus;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

/** AI / 抓取抽取出的配件草稿（尚未入库） */
export interface CustomAccessoryDraft {
  name: string;
  sku: string | null;
  productUrl: string | null;
  itemType: CustomItemType;
  category: CustomCategory;
  interfaceNote: string | null;
  specNote: string | null;
  applicableNote: string | null;
}

/** 配件候选（待审核） */
export interface CustomAccessoryCandidate {
  id: string;
  hostModel: string | null;
  hostSku: string | null;
  /** 来源类型：wiki / manual / page */
  sourceKind: string;
  sourceUrl: string | null;
  sourceTitle: string | null;
  rawText: string | null;
  items: CustomAccessoryDraft[];
  status: CustomCandidateStatus;
  reviewNote: string | null;
  createdAt: string;
}

export interface CustomAccessoryQuery {
  q?: string;
  category?: CustomCategory;
  itemType?: CustomItemType;
  hostModel?: string;
  hostSku?: string;
  limit?: number;
}

export interface CustomAccessoryListResponse {
  items: CustomAccessory[];
  total: number;
}

/** 从 wiki / 手册抽取候选 */
export interface CustomScanRequest {
  /** 主机型号，如 J4012 */
  hostModel?: string;
  /** 主机 SKU，如 110110145 */
  hostSku?: string;
  /** 明确的页面链接（wiki 或 PDF） */
  url?: string;
}

export interface CustomScanResponse {
  hostModel: string | null;
  hostSku: string | null;
  created: number;
  updated: number;
  candidates: CustomAccessoryCandidate[];
  /** 抽取失败的来源说明 */
  failures: string[];
}

/** 轻定制项目条目 */
export interface CustomProjectItem {
  id: string;
  projectId: string;
  itemKind: CustomProjectItemKind;
  sku: string | null;
  productName: string;
  accessoryId: string | null;
  quantity: number;
  note: string | null;
  sortOrder: number;
}

/** 项目列表行 */
export interface CustomProjectSummary {
  id: string;
  title: string;
  customer: string | null;
  requirement: string;
  tags: string[];
  status: CustomProjectStatus;
  note: string | null;
  ownerId: string | null;
  itemCount: number;
  createdAt: string;
  updatedAt: string;
}

/** 项目详情 */
export interface CustomProject {
  id: string;
  title: string;
  customer: string | null;
  requirement: string;
  tags: string[];
  status: CustomProjectStatus;
  note: string | null;
  ownerId: string | null;
  items: CustomProjectItem[];
  createdAt: string;
  updatedAt: string;
}

export interface CreateCustomProjectItemRequest {
  itemKind: CustomProjectItemKind;
  sku?: string;
  productName: string;
  accessoryId?: string;
  quantity?: number;
  note?: string;
}

export interface CreateCustomProjectRequest {
  title: string;
  customer?: string;
  requirement: string;
  tags?: string[];
  status?: CustomProjectStatus;
  note?: string;
  items?: CreateCustomProjectItemRequest[];
}

export interface UpdateCustomProjectRequest {
  title?: string;
  customer?: string;
  requirement?: string;
  tags?: string[];
  status?: CustomProjectStatus;
  note?: string;
}

export interface CustomProjectListResponse {
  items: CustomProjectSummary[];
  total: number;
}

/** 收藏条目 */
export interface CustomFavoriteItem {
  id: string;
  sku: string;
  productName: string;
  productUrl: string | null;
  createdAt: string;
}

export interface ToggleCustomFavoriteRequest {
  sku: string;
  productName: string;
  productUrl?: string;
}

export interface ToggleCustomFavoriteResponse {
  favorite: boolean;
}

/** 产品卡规格行 */
export interface CustomSpecRow {
  label: string;
  value: string;
}

/** 产品卡：选型查询的核心结果 */
export interface CustomProduct {
  sku: string;
  productName: string;
  productUrl: string | null;
  productCategory: string;
  model: string | null;
  /** 商详页规格；`status=failed` 时为空 */
  specs: CustomSpecRow[];
  specStatus: 'ok' | 'missing' | 'failed';
  specNote: string | null;
  /** 箱内清单（商详页 Part List 原文） */
  partList: string[];
  documents: { title: string; url: string; kind: string }[];
  accessories: CustomAccessory[];
  /** 商详页 JSON-LD 报价；null 表示没有可用报价，对外报价仍须再确认 */
  price: { amount: number; currency: string } | null;
  /** 报价快照的抓取时间（ISO） */
  priceFetchedAt: string | null;
  favorite: boolean;
}

/** 选型查询结果 */
export interface CustomSearchResponse {
  keyword: string;
  /** 命中方式：sku / model / keyword / requirement */
  matchType: 'sku' | 'model' | 'keyword' | 'requirement';
  products: CustomProduct[];
  /** 需求型查询时命中的配件 */
  accessories: CustomAccessory[];
}

