// client/src/types/index.ts

// 导出其他类型
export * from './common';

// ── 售前智能助手（RAG）业务类型 ──
// 接口契约来自 shared/api.interface.ts，此处只补充前端专用类型

export type {
  AdoptDraftResult,
  AnswerStageKey,
  AnswerStageStatus,
  AnswerStageTrace,
  AnswerSource,
  ApproveFaqDraftResult,
  ChatChannel,
  ChatRequest,
  ChatResponse,
  ContextResolution,
  JetpackFlashSupport,
  JetpackFlashVersion,
  Chunk,
  ConfidenceLevel,
  CreateDraftRequest,
  CreateDraftResult,
  CreateFaqRequest,
  CreateFileMaterialRequest,
  CreateLinkMaterialRequest,
  FeedbackRequest,
  FeedbackResult,
  FeedbackType,
  FaqDraft,
  FaqDraftListResult,
  FaqDraftStatus,
  FaqItem,
  FaqListQuery,
  FaqListResult,
  FaqMatchInfo,
  FaqSourceResult,
  FaqStatus,
  EvidenceItem,
  EvidenceKind,
  FileType,
  GuardrailReason,
  LowScoreQaListResult,
  LowScoreQaQuery,
  Material,
  MaterialListQuery,
  MaterialListResult,
  MaterialSourceType,
  MaterialStatus,
  OptimizationDraft,
  OptimizationDraftListResult,
  OptimizationDraftQuery,
  OptimizationDraftScoreData,
  OptimizationDraftStatus,
  PaginatedResult,
  QaFeedbackFilter,
  QaFeedbackListResult,
  QaFeedbackQuery,
  QaHistoryItem,
  QaHistoryListResult,
  QaHistoryQuery,
  RecalculateResult,
  ReviewFaqRequest,
  ScoreBreakdown,
  ScoreDimension,
  SourceReference,
  UpdateDraftRequest,
  UpdateFaqDraftRequest,
  UpdateFaqRequest,
  VerificationInfo,
  VerificationQuestionType,
  WebPageReference,
} from '@shared/api.interface';

export {
  ANSWER_STAGE_KEYS,
  ANSWER_STAGE_LABELS,
  ANSWER_STAGE_STATUSES,
  ANSWER_STAGE_STATUS_LABELS,
  CHAT_CHANNELS,
  CONFIDENCE_LEVELS,
  CONFIDENCE_LEVEL_LABELS,
  EVIDENCE_KINDS,
  EVIDENCE_KIND_LABELS,
  FAQ_DRAFT_STATUSES,
  FAQ_DRAFT_STATUS_LABELS,
  FAQ_REVIEW_ACTIONS,
  FAQ_STATUSES,
  FAQ_STATUS_LABELS,
  FEEDBACK_TYPES,
  FILE_TYPES,
  FILE_TYPE_LABELS,
  GUARDRAIL_REASONS,
  GUARDRAIL_REASON_LABELS,
  LOW_SCORE_THRESHOLD,
  MATERIAL_SOURCE_TYPES,
  MATERIAL_SOURCE_TYPE_LABELS,
  MATERIAL_STATUSES,
  MATERIAL_STATUS_LABELS,
  OPTIMIZATION_DRAFT_STATUSES,
  OPTIMIZATION_DRAFT_STATUS_LABELS,
  QA_FEEDBACK_FILTERS,
  QA_FEEDBACK_FILTER_LABELS,
  SCORE_DIMENSIONS,
  SCORE_DIMENSION_LABELS,
  VERIFICATION_QUESTION_TYPES,
  VERIFICATION_QUESTION_TYPE_LABELS,
  isFeedbackType,
  isFaqStatus,
  isFileType,
  isMaterialSourceType,
  isMaterialStatus,
  isOptimizationDraftStatus,
} from '@shared/api.interface';

export interface ChatMessageData {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  /** 该助手回答对应的用户提问，用于答案下方的记录 / 方案 / FAQ 动作 */
  question?: string;
  /** 客户随问题发来的图片（问答页上传 / 粘贴），用于消息内回显 */
  imageUrl?: string | null;
  /** 图片识别结果，作为提问依据与用户消息一起展示 */
  imageInsight?: string | null;
  /** 资料类问题命中的型号与商详 / 文件链接 */
  docLinks?: import('@shared/api.interface').AiContextDocLink[];
  /** 本轮注入上下文的产品资料，保存记录时携带 */
  presalesDocs?: import('@shared/api.interface').AiContextDoc[];
  sources?: import('@shared/api.interface').SourceReference[];
  webPages?: import('@shared/api.interface').WebPageReference[];
  selectionGuides?: import('@shared/api.interface').SelectionGuideReference[];
  webSearch?: import('@shared/api.interface').WebSearchInfo | null;
  isGrounded?: boolean;
  relevanceScore?: number;
  score?: number;
  scoreBreakdown?: import('@shared/api.interface').ScoreBreakdown | null;
  historyId?: string;
  feedback?: import('@shared/api.interface').FeedbackType | null;
  sessionId?: string;
  answerSource?: import('@shared/api.interface').AnswerSource;
  faqMatch?: import('@shared/api.interface').FaqMatchInfo | null;
  verification?: import('@shared/api.interface').VerificationInfo | null;
  trace?: import('@shared/api.interface').AnswerStageTrace[];
  product?: import('@shared/api.interface').ChatProductInfo | null;
  contextResolution?: import('@shared/api.interface').ContextResolution | null;
  jetpackFlash?: import('@shared/api.interface').JetpackFlashSupport | null;
  createdAt: string;
}

export interface UploadProgress {
  fileName: string;
  progress: number;
  status: 'uploading' | 'success' | 'error';
  error?: string;
}