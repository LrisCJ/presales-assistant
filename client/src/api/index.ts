// 数据访问层 — 全部通过后端 /api 接口读写，不保留任何本地演示数据。

import { axiosForBackend } from '@lark-apaas/client-toolkit/utils/getAxiosForBackend';
import { getDataloom } from '@lark-apaas/client-toolkit/dataloom';
import { getDefaultBucketId } from '@lark-apaas/client-toolkit/tools/storage';
import type {
  AdoptDraftResult,
  ApproveFaqDraftResult,
  ChatRequest,
  ChatResponse,
  Chunk,
  ChunkListResult,
  ProductDocument,
  SkuImportResult,
  SkuImportRow,
  SkuListResult,
  CreateDraftResult,
  CreateFaqRequest,
  CreateFileMaterialRequest,
  CreateLinkMaterialRequest,
  EmbeddingProgress,
  EmbeddingRunResult,
  ImportModelRelationsRequest,
  ImportModelRelationsResponse,
  ModelRelationListResponse,
  ModelRelationStatus,
  ReviewModelRelationsRequest,
  ReviewModelRelationsResponse,
  FeedbackRequest,
  FeedbackResult,
  FeedbackType,
  CreateGoldenQaCaseRequest,
  GoldenQaCase,
  GoldenQaCaseListResult,
  GoldenQaCaseQuery,
  GoldenQaRunHistoryListResult,
  GoldenQaRunResult,
  QualityGapListResult,
  QualityGapQuery,
  SuspectSourceListResult,
  SuspectSourceQuery,
  UpdateGoldenQaCaseRequest,
  FaqItem,
  FaqDraft,
  FaqDraftListResult,
  FaqListQuery,
  FaqListResult,
  FaqSourceResult,
  LowScoreQaListResult,
  LowScoreQaQuery,
  Material,
  MaterialListQuery,
  MaterialListResult,
  OptimizationDraft,
  OptimizationDraftListResult,
  OptimizationDraftQuery,
  ProductCategory,
  QaFeedbackListResult,
  QaFeedbackQuery,
  QaHistoryListResult,
  QaHistoryQuery,
  RecalculateResult,
  ReviewFaqRequest,
  UpdateDraftRequest,
  UpdateFaqDraftRequest,
  UpdateFaqRequest,
} from '@shared/api.interface';
import { getApiErrorMessage } from '@/utils/api-error';

type QueryValue = string | number | undefined;

/** 只保留有值的查询参数，避免出现 status= 这类空串参数 */
const buildQuery = (params: Record<string, QueryValue>): Record<string, string | number> => {
  const query: Record<string, string | number> = {};
  Object.entries(params).forEach(([key, value]: [string, QueryValue]) => {
    if (value !== undefined && value !== '') {
      query[key] = value;
    }
  });
  return query;
};

const materialPath = (id: string, suffix = ''): string =>
  `/api/materials/${encodeURIComponent(id)}${suffix}`;

// ── 材料 ──

export async function uploadFile(
  file: File,
  onProgress?: (progress: number) => void,
): Promise<Material> {
  try {
    onProgress?.(15);
    const dataloom = await getDataloom();
    const { data, error } = await dataloom
      .storage
      .from(getDefaultBucketId())
      .uploadFile(file);
    if (error) {
      // 保留 dataloom 的原始错误信息（如 429 限流），不要吞掉
      throw error;
    }
    onProgress?.(60);
    const payload: CreateFileMaterialRequest = {
      fileName: file.name,
      bucketId: data.bucket_id,
      filePath: data.file_path,
      downloadUrl: data.download_url,
      fileSize: file.size,
    };
    const response = await axiosForBackend.post<Material>(
      '/api/materials/upload',
      payload,
    );
    onProgress?.(100);
    return response.data;
  } catch (err) {
    throw new Error(getApiErrorMessage(err, '文件上传失败'));
  }
}

export async function submitLink(url: string, title: string): Promise<Material> {
  try {
    const payload: CreateLinkMaterialRequest = { url, title };
    const response = await axiosForBackend.post<Material>(
      '/api/materials/link',
      payload,
    );
    return response.data;
  } catch (err) {
    throw new Error(getApiErrorMessage(err, '提交链接失败'));
  }
}

export async function submitGitHub(url: string, title: string): Promise<Material> {
  try {
    const payload: CreateLinkMaterialRequest = { url, title };
    const response = await axiosForBackend.post<Material>(
      '/api/materials/github',
      payload,
    );
    return response.data;
  } catch (err) {
    throw new Error(getApiErrorMessage(err, '提交 GitHub 仓库失败'));
  }
}

export async function listMaterials(
  params: MaterialListQuery,
): Promise<MaterialListResult> {
  try {
    const query = buildQuery({
      page: params.page,
      pageSize: params.pageSize,
      status: params.status,
      sourceType: params.sourceType,
      search: params.search?.trim() || undefined,
    });
    const response = await axiosForBackend.get<MaterialListResult>('/api/materials', {
      params: query,
    });
    return response.data;
  } catch (err) {
    throw new Error(getApiErrorMessage(err, '加载材料列表失败'));
  }
}

export async function getMaterial(id: string): Promise<Material> {
  try {
    const response = await axiosForBackend.get<Material>(materialPath(id));
    return response.data;
  } catch (err) {
    throw new Error(getApiErrorMessage(err, '加载材料详情失败'));
  }
}

export async function getChunks(
  id: string,
  page?: number,
  pageSize?: number,
): Promise<Chunk[]> {
  try {
    const query = buildQuery({ page, pageSize });
    const response = await axiosForBackend.get<ChunkListResult>(
      materialPath(id, '/chunks'),
      { params: query },
    );
    return response.data.items;
  } catch (err) {
    throw new Error(getApiErrorMessage(err, '加载分块失败'));
  }
}

export async function deleteMaterial(id: string): Promise<void> {
  try {
    await axiosForBackend.delete<{ success: boolean }>(materialPath(id));
  } catch (err) {
    throw new Error(getApiErrorMessage(err, '删除材料失败'));
  }
}

export async function reprocessMaterial(id: string): Promise<Material> {
  try {
    const response = await axiosForBackend.post<Material>(
      materialPath(id, '/reprocess'),
    );
    return response.data;
  } catch (err) {
    throw new Error(getApiErrorMessage(err, '重新处理失败'));
  }
}

// ── 向量回填 ──

export async function getEmbeddingProgress(): Promise<EmbeddingProgress> {
  try {
    const response = await axiosForBackend.get<EmbeddingProgress>(
      '/api/materials/embed-progress',
    );
    return response.data;
  } catch (err) {
    throw new Error(getApiErrorMessage(err, '加载向量回填进度失败'));
  }
}

export async function runEmbeddingBackfill(payload?: {
  batchSize?: number;
  rounds?: number;
}): Promise<EmbeddingRunResult> {
  try {
    const response = await axiosForBackend.post<EmbeddingRunResult>(
      '/api/materials/embed-run',
      payload ?? {},
    );
    return response.data;
  } catch (err) {
    throw new Error(getApiErrorMessage(err, '向量回填失败'));
  }
}

export async function retryFailedEmbeddings(): Promise<{ cleared: number }> {
  try {
    const response = await axiosForBackend.post<{ cleared: number }>(
      '/api/materials/embed-retry-failed',
    );
    return response.data;
  } catch (err) {
    throw new Error(getApiErrorMessage(err, '重试失败章节失败'));
  }
}

// ── 问答 ──

export async function chat(req: ChatRequest): Promise<ChatResponse> {
  try {
    const response = await axiosForBackend.post<ChatResponse>('/api/chat', req);
    return response.data;
  } catch (err) {
    throw new Error(getApiErrorMessage(err, '发送失败，请重试'));
  }
}

export async function getHistory(params?: QaHistoryQuery): Promise<QaHistoryListResult> {
  try {
    const query = buildQuery({
      page: params?.page,
      pageSize: params?.pageSize,
      sessionId: params?.sessionId,
    });
    const response = await axiosForBackend.get<QaHistoryListResult>(
      '/api/chat/history',
      { params: query },
    );
    return response.data;
  } catch (err) {
    throw new Error(getApiErrorMessage(err, '加载问答历史失败'));
  }
}

export async function sendFeedback(
  id: string,
  feedback: FeedbackType,
  correction?: string,
): Promise<FeedbackResult> {
  try {
    const payload: FeedbackRequest = {
      id,
      feedback,
      correction: correction?.trim() || undefined,
    };
    const response = await axiosForBackend.post<FeedbackResult>(
      '/api/chat/feedback',
      payload,
    );
    return response.data;
  } catch (err) {
    throw new Error(getApiErrorMessage(err, '反馈提交失败'));
  }
}

// ── 评分与优化草稿 ──

export async function listLowScoreQa(
  params: LowScoreQaQuery,
): Promise<LowScoreQaListResult> {
  try {
    const query = buildQuery({
      page: params.page,
      pageSize: params.pageSize,
      threshold: params.threshold,
    });
    const response = await axiosForBackend.get<LowScoreQaListResult>(
      '/api/scoring/low-score',
      { params: query },
    );
    return response.data;
  } catch (err) {
    throw new Error(getApiErrorMessage(err, '加载低分问答失败'));
  }
}

export async function listQaFeedback(
  params: QaFeedbackQuery,
): Promise<QaFeedbackListResult> {
  try {
    const query = buildQuery({
      page: params.page,
      pageSize: params.pageSize,
      feedback: params.feedback,
    });
    const response = await axiosForBackend.get<QaFeedbackListResult>(
      '/api/scoring/qa-feedback',
      { params: query },
    );
    return response.data;
  } catch (err) {
    throw new Error(getApiErrorMessage(err, '加载问答反馈失败'));
  }
}

export async function recalculateScores(): Promise<RecalculateResult> {
  try {
    const response = await axiosForBackend.post<RecalculateResult>(
      '/api/scoring/recalculate',
    );
    return response.data;
  } catch (err) {
    throw new Error(getApiErrorMessage(err, '重评历史问答失败'));
  }
}

export async function listDrafts(
  params: OptimizationDraftQuery,
): Promise<OptimizationDraftListResult> {
  try {
    const query = buildQuery({
      page: params.page,
      pageSize: params.pageSize,
      status: params.status,
    });
    const response = await axiosForBackend.get<OptimizationDraftListResult>(
      '/api/scoring/drafts',
      { params: query },
    );
    return response.data;
  } catch (err) {
    throw new Error(getApiErrorMessage(err, '加载优化草稿失败'));
  }
}

export async function createDraft(qaId: string): Promise<CreateDraftResult> {
  try {
    const response = await axiosForBackend.post<CreateDraftResult>(
      '/api/scoring/drafts',
      { qaId },
    );
    return response.data;
  } catch (err) {
    throw new Error(getApiErrorMessage(err, '生成优化草稿失败'));
  }
}

export async function updateDraft(
  id: string,
  body: UpdateDraftRequest,
): Promise<OptimizationDraft> {
  try {
    const response = await axiosForBackend.patch<OptimizationDraft>(
      `/api/scoring/drafts/${encodeURIComponent(id)}`,
      body,
    );
    return response.data;
  } catch (err) {
    throw new Error(getApiErrorMessage(err, '保存优化草稿失败'));
  }
}

export async function adoptDraft(id: string): Promise<AdoptDraftResult> {
  try {
    const response = await axiosForBackend.post<AdoptDraftResult>(
      `/api/scoring/drafts/${encodeURIComponent(id)}/adopt`,
    );
    return response.data;
  } catch (err) {
    throw new Error(getApiErrorMessage(err, '采纳优化草稿失败'));
  }
}

// ── FAQ 库 ──

const faqPath = (id: string, suffix = ''): string =>
  `/api/faq/${encodeURIComponent(id)}${suffix}`;

export async function createFaq(body: CreateFaqRequest): Promise<FaqItem> {
  try {
    const response = await axiosForBackend.post<FaqItem>('/api/faq', body);
    return response.data;
  } catch (err) {
    throw new Error(getApiErrorMessage(err, '提交 FAQ 收录失败'));
  }
}

export async function listFaq(params: FaqListQuery): Promise<FaqListResult> {
  try {
    const query = buildQuery({
      page: params.page,
      pageSize: params.pageSize,
      status: params.status,
      keyword: params.keyword?.trim() || undefined,
    });
    const response = await axiosForBackend.get<FaqListResult>('/api/faq', {
      params: query,
    });
    return response.data;
  } catch (err) {
    throw new Error(getApiErrorMessage(err, '加载 FAQ 列表失败'));
  }
}

export async function listFaqDrafts(params: {
  page?: number;
  pageSize?: number;
}): Promise<FaqDraftListResult> {
  try {
    const query = buildQuery({ page: params.page, pageSize: params.pageSize });
    const response = await axiosForBackend.get<FaqDraftListResult>('/api/faq/drafts', {
      params: query,
    });
    return response.data;
  } catch (err) {
    throw new Error(getApiErrorMessage(err, '加载 FAQ 草稿失败'));
  }
}

export async function approveFaqDraft(id: string): Promise<ApproveFaqDraftResult> {
  try {
    const response = await axiosForBackend.post<ApproveFaqDraftResult>(
      `/api/faq/drafts/${id}/approve`,
      {},
    );
    return response.data;
  } catch (err) {
    throw new Error(getApiErrorMessage(err, '审核 FAQ 草稿失败'));
  }
}

export async function discardFaqDraft(id: string): Promise<void> {
  try {
    await axiosForBackend.delete<{ success: boolean }>(`/api/faq/drafts/${id}`);
  } catch (err) {
    throw new Error(getApiErrorMessage(err, '丢弃 FAQ 草稿失败'));
  }
}

export async function updateFaqDraft(
  id: string,
  body: UpdateFaqDraftRequest,
): Promise<FaqDraft> {
  try {
    const response = await axiosForBackend.patch<FaqDraft>(`/api/faq/drafts/${id}`, body);
    return response.data;
  } catch (err) {
    throw new Error(getApiErrorMessage(err, '保存 FAQ 草稿失败'));
  }
}

export async function updateFaq(
  id: string,
  body: UpdateFaqRequest,
): Promise<FaqItem> {
  try {
    const response = await axiosForBackend.patch<FaqItem>(faqPath(id), body);
    return response.data;
  } catch (err) {
    throw new Error(getApiErrorMessage(err, '保存 FAQ 失败'));
  }
}

export async function reviewFaq(
  id: string,
  body: ReviewFaqRequest,
): Promise<FaqItem> {
  try {
    const response = await axiosForBackend.post<FaqItem>(
      faqPath(id, '/review'),
      body,
    );
    return response.data;
  } catch (err) {
    throw new Error(getApiErrorMessage(err, '审核操作失败'));
  }
}

export async function deleteFaq(id: string): Promise<void> {
  try {
    await axiosForBackend.delete<{ success: boolean }>(faqPath(id));
  } catch (err) {
    throw new Error(getApiErrorMessage(err, '删除 FAQ 失败'));
  }
}

export async function getFaqSource(id: string): Promise<FaqSourceResult> {
  try {
    const response = await axiosForBackend.get<FaqSourceResult>(
      faqPath(id, '/source'),
    );
    return response.data;
  } catch (err) {
    throw new Error(getApiErrorMessage(err, '加载来源会话失败'));
  }
}

// ── 质量缺口与疑似来源 ──

export async function listQualityGaps(
  params: QualityGapQuery,
): Promise<QualityGapListResult> {
  try {
    const query = buildQuery({
      page: params.page,
      pageSize: params.pageSize,
      type: params.type,
    });
    const response = await axiosForBackend.get<QualityGapListResult>(
      '/api/scoring/quality-gaps',
      { params: query },
    );
    return response.data;
  } catch (err) {
    throw new Error(getApiErrorMessage(err, '加载质量缺口失败'));
  }
}

export async function listSuspectSources(
  params: SuspectSourceQuery,
): Promise<SuspectSourceListResult> {
  try {
    const query = buildQuery({ page: params.page, pageSize: params.pageSize });
    const response = await axiosForBackend.get<SuspectSourceListResult>(
      '/api/scoring/suspect-sources',
      { params: query },
    );
    return response.data;
  } catch (err) {
    throw new Error(getApiErrorMessage(err, '加载疑似来源失败'));
  }
}

export async function clearSuspectSource(chunkId: string): Promise<void> {
  try {
    await axiosForBackend.delete<{ success: boolean }>(
      `/api/scoring/suspect-sources/${encodeURIComponent(chunkId)}`,
    );
  } catch (err) {
    throw new Error(getApiErrorMessage(err, '清除疑似标记失败'));
  }
}

// ── 黄金回归集 ──

export async function listGoldenCases(
  params: GoldenQaCaseQuery,
): Promise<GoldenQaCaseListResult> {
  try {
    const query = buildQuery({
      page: params.page,
      pageSize: params.pageSize,
      enabled: params.enabled === undefined ? undefined : String(params.enabled),
    });
    const response = await axiosForBackend.get<GoldenQaCaseListResult>(
      '/api/eval/cases',
      { params: query },
    );
    return response.data;
  } catch (err) {
    throw new Error(getApiErrorMessage(err, '加载回归集失败'));
  }
}

export async function createGoldenCase(
  body: CreateGoldenQaCaseRequest,
): Promise<GoldenQaCase> {
  try {
    const response = await axiosForBackend.post<GoldenQaCase>(
      '/api/eval/cases',
      body,
    );
    return response.data;
  } catch (err) {
    throw new Error(getApiErrorMessage(err, '新建回归用例失败'));
  }
}

export async function updateGoldenCase(
  id: string,
  body: UpdateGoldenQaCaseRequest,
): Promise<GoldenQaCase> {
  try {
    const response = await axiosForBackend.patch<GoldenQaCase>(
      `/api/eval/cases/${encodeURIComponent(id)}`,
      body,
    );
    return response.data;
  } catch (err) {
    throw new Error(getApiErrorMessage(err, '更新回归用例失败'));
  }
}

export async function deleteGoldenCase(id: string): Promise<void> {
  try {
    await axiosForBackend.delete<{ success: boolean }>(
      `/api/eval/cases/${encodeURIComponent(id)}`,
    );
  } catch (err) {
    throw new Error(getApiErrorMessage(err, '删除回归用例失败'));
  }
}

export async function runGoldenCases(): Promise<GoldenQaRunResult> {
  try {
    const response = await axiosForBackend.post<GoldenQaRunResult>(
      '/api/eval/run',
      {},
    );
    return response.data;
  } catch (err) {
    throw new Error(getApiErrorMessage(err, '运行回归集失败'));
  }
}

export async function listGoldenRunHistory(params: {
  page?: number;
  pageSize?: number;
}): Promise<GoldenQaRunHistoryListResult> {
  try {
    const query = buildQuery({ page: params.page, pageSize: params.pageSize });
    const response = await axiosForBackend.get<GoldenQaRunHistoryListResult>(
      '/api/eval/runs',
      { params: query },
    );
    return response.data;
  } catch (err) {
    throw new Error(getApiErrorMessage(err, '加载回归历史失败'));
  }
}

export async function listModelRelations(params: {
  page?: number;
  pageSize?: number;
  status?: ModelRelationStatus;
  keyword?: string;
}): Promise<ModelRelationListResponse> {
  try {
    const query = buildQuery({
      page: params.page,
      pageSize: params.pageSize,
      status: params.status,
      keyword: params.keyword,
    });
    const response = await axiosForBackend.get<ModelRelationListResponse>(
      '/api/models/relations',
      { params: query },
    );
    return response.data;
  } catch (err) {
    throw new Error(getApiErrorMessage(err, '加载型号关系失败'));
  }
}

export async function importModelRelations(
  body: ImportModelRelationsRequest,
): Promise<ImportModelRelationsResponse> {
  try {
    const response = await axiosForBackend.post<ImportModelRelationsResponse>(
      '/api/models/relations/import',
      body,
    );
    return response.data;
  } catch (err) {
    throw new Error(getApiErrorMessage(err, '导入型号关系失败'));
  }
}

export async function reviewModelRelations(
  body: ReviewModelRelationsRequest,
): Promise<ReviewModelRelationsResponse> {
  try {
    const response = await axiosForBackend.post<ReviewModelRelationsResponse>(
      '/api/models/relations/review',
      body,
    );
    return response.data;
  } catch (err) {
    throw new Error(getApiErrorMessage(err, '审核型号关系失败'));
  }
}

export async function listSkus(params: {
  keyword?: string;
  category?: ProductCategory;
  page?: number;
  pageSize?: number;
}): Promise<SkuListResult> {
  try {
    const response = await axiosForBackend.get<SkuListResult>('/api/sku', {
      params: {
        keyword: params.keyword || undefined,
        category: params.category || undefined,
        page: params.page,
        pageSize: params.pageSize,
      },
    });
    return response.data;
  } catch (err) {
    throw new Error(getApiErrorMessage(err, '加载 SKU 列表失败'));
  }
}

export async function importSkus(rows: SkuImportRow[]): Promise<SkuImportResult> {
  try {
    const response = await axiosForBackend.post<SkuImportResult>('/api/sku/import', {
      rows,
    });
    return response.data;
  } catch (err) {
    throw new Error(getApiErrorMessage(err, '导入 SKU 数据失败'));
  }
}

export async function refreshSkuDocuments(
  sku: string,
): Promise<{ documents: ProductDocument[]; wikiUrl: string | null }> {
  try {
    const response = await axiosForBackend.post<{
      documents: ProductDocument[];
      wikiUrl: string | null;
    }>(`/api/sku/${encodeURIComponent(sku)}/documents`);
    return response.data;
  } catch (err) {
    throw new Error(getApiErrorMessage(err, '抓取产品文档失败'));
  }
}
