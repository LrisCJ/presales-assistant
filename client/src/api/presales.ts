import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { capabilityClient } from '@lark-apaas/client-toolkit';
import { axiosForBackend } from '@lark-apaas/client-toolkit/utils/getAxiosForBackend';
import { getDataloom } from '@lark-apaas/client-toolkit/dataloom';
import { getDefaultBucketId } from '@lark-apaas/client-toolkit/tools/storage';

import type {
  AiContextRequest,
  AiContextResponse,
  AnalyzeDocResult,
  ApproveLinkCandidateRequest,
  BoardLibraryQuery,
  BoardLibraryResponse,
  BoardLibrarySyncResult,
  ConsistencyCandidate,
  ConsistencyCheckRequest,
  ConsistencyCheckResult,
  ConsistencyIssue,
  ConsistencyIssueListQuery,
  ConsistencyIssueListResponse,
  ConsistencySummary,
  CreateDocRequest,
  CreateRecordRequest,
  DocListQuery,
  DocListResponse,
  DocSourceFile,
  FaqConflictCheckResult,
  LinkCandidateListQuery,
  LinkCandidateListResponse,
  LinkCandidateSummary,
  MatrixQuery,
  MatrixTableData,
  PresalesDoc,
  PresalesRecord,
  PresalesRecordSummary,
  PresalesStats,
  RecordListQuery,
  RecordListResponse,
  ResolveConsistencyIssueRequest,
  UpdateDocRequest,
} from '@shared/api.interface';
import type {
  PresalesAssistantAiInput,
  PresalesAssistantAiOutput,
} from '@shared/plugin-types';

const AI_PLUGIN_ID = 'presales_assistant_ai';

const fetchDocs = async (query: DocListQuery): Promise<DocListResponse> => {
  const response = await axiosForBackend.get('/api/presales/docs', {
    params: query,
  });
  return response.data;
};

const fetchDoc = async (id: string): Promise<PresalesDoc> => {
  const response = await axiosForBackend.get(`/api/presales/docs/${id}`);
  return response.data;
};

const fetchMatrix = async (query: MatrixQuery): Promise<MatrixTableData> => {
  const keyword = query.keyword?.trim() ?? '';
  const response = await axiosForBackend.get('/api/presales/params', {
    params: {
      tableKey: query.tableKey,
      ...(keyword.length > 0 ? { keyword } : {}),
    },
  });
  return response.data;
};

const fetchRecords = async (
  query: RecordListQuery,
): Promise<RecordListResponse> => {
  const response = await axiosForBackend.get('/api/presales/records', {
    params: query,
  });
  return response.data;
};

const fetchRecord = async (id: string): Promise<PresalesRecord> => {
  const response = await axiosForBackend.get(`/api/presales/records/${id}`);
  return response.data;
};

const fetchStats = async (): Promise<PresalesStats> => {
  const response = await axiosForBackend.get('/api/presales/stats');
  return response.data;
};

const fetchConsistencySummary = async (): Promise<ConsistencySummary> => {
  const response = await axiosForBackend.get(
    '/api/presales/consistency/summary',
  );
  return response.data;
};

const fetchConsistencyCandidates = async (): Promise<ConsistencyCandidate[]> => {
  const response = await axiosForBackend.get(
    '/api/presales/consistency/candidates',
  );
  return response.data;
};

const fetchConsistencyIssues = async (
  query: ConsistencyIssueListQuery,
): Promise<ConsistencyIssueListResponse> => {
  const response = await axiosForBackend.get(
    '/api/presales/consistency/issues',
    { params: query },
  );
  return response.data;
};

export const useConsistencySummary = () =>
  useQuery({
    queryKey: ['presales-consistency-summary'],
    queryFn: fetchConsistencySummary,
    refetchInterval: 120000,
  });

export const useConsistencyCandidates = () =>
  useQuery({
    queryKey: ['presales-consistency-candidates'],
    queryFn: fetchConsistencyCandidates,
  });

export const useConsistencyIssues = (query: ConsistencyIssueListQuery) =>
  useQuery({
    queryKey: ['presales-consistency-issues', query],
    queryFn: () => fetchConsistencyIssues(query),
  });

export const useConsistencyCheck = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: ConsistencyCheckRequest) =>
      axiosForBackend
        .post('/api/presales/consistency/check', body)
        .then((response) => response.data as ConsistencyCheckResult),
    retry: false,
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ['presales-consistency-summary'],
      });
      void queryClient.invalidateQueries({
        queryKey: ['presales-consistency-issues'],
      });
      void queryClient.invalidateQueries({ queryKey: ['presales-docs'] });
    },
  });
};

export const useResolveConsistencyIssue = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { id: string; body: ResolveConsistencyIssueRequest }) =>
      axiosForBackend
        .post(`/api/presales/consistency/issues/${input.id}/resolve`, input.body)
        .then((response) => response.data as ConsistencyIssue),
    retry: false,
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ['presales-consistency-summary'],
      });
      void queryClient.invalidateQueries({
        queryKey: ['presales-consistency-issues'],
      });
      void queryClient.invalidateQueries({ queryKey: ['presales-docs'] });
    },
  });
};

const fetchFaqConflicts = async (
  faqId: string,
): Promise<ConsistencyIssue[]> => {
  const response = await axiosForBackend.get(
    `/api/presales/consistency/faq/${faqId}/issues`,
  );
  return response.data;
};

export const useFaqConflicts = (faqId: string | null) =>
  useQuery({
    queryKey: ['presales-faq-conflicts', faqId],
    queryFn: () => fetchFaqConflicts(faqId as string),
    enabled: Boolean(faqId),
  });

export const useFaqConflictCheck = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (faqId?: string) =>
      axiosForBackend
        .post('/api/presales/consistency/faq-check', faqId ? { faqId } : {})
        .then((response) => response.data as FaqConflictCheckResult),
    retry: false,
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ['presales-consistency-summary'],
      });
      void queryClient.invalidateQueries({
        queryKey: ['presales-consistency-issues'],
      });
      void queryClient.invalidateQueries({ queryKey: ['presales-faq-conflicts'] });
    },
  });
};

export const useDocs = (query: DocListQuery) =>
  useQuery({
    queryKey: ['presales-docs', query],
    queryFn: () => fetchDocs(query),
  });

export const useDoc = (id: string | undefined) =>
  useQuery({
    queryKey: ['presales-doc', id],
    queryFn: () => fetchDoc(id as string),
    enabled: Boolean(id),
  });

export const useDocStats = () =>
  useQuery({ queryKey: ['presales-stats'], queryFn: fetchStats });

export const useMatrix = (query: MatrixQuery) =>
  useQuery({
    queryKey: ['presales-matrix', query],
    queryFn: () => fetchMatrix(query),
  });

export const useRecords = (query: RecordListQuery) =>
  useQuery({
    queryKey: ['presales-records', query],
    queryFn: () => fetchRecords(query),
  });

export const useRecord = (id: string | undefined) =>
  useQuery({
    queryKey: ['presales-record', id],
    queryFn: () => fetchRecord(id as string),
    enabled: Boolean(id),
  });

export const useCreateDoc = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateDocRequest) =>
      axiosForBackend
        .post('/api/presales/docs', body)
        .then((response) => response.data as PresalesDoc),
    retry: false,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['presales-docs'] });
      void queryClient.invalidateQueries({ queryKey: ['presales-stats'] });
    },
  });
};

export const useUpdateDoc = (id: string) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: UpdateDocRequest) =>
      axiosForBackend
        .patch(`/api/presales/docs/${id}`, body)
        .then((response) => response.data as PresalesDoc),
    retry: false,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['presales-docs'] });
      void queryClient.invalidateQueries({ queryKey: ['presales-doc', id] });
      void queryClient.invalidateQueries({ queryKey: ['presales-stats'] });
    },
  });
};

export const useDeleteDoc = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      axiosForBackend
        .delete(`/api/presales/docs/${id}`)
        .then((response) => response.data as { id: string }),
    retry: false,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['presales-docs'] });
      void queryClient.invalidateQueries({ queryKey: ['presales-stats'] });
    },
  });
};

export const useCreateRecord = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateRecordRequest) =>
      axiosForBackend
        .post('/api/presales/records', body)
        .then((response) => response.data as PresalesRecord),
    retry: false,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['presales-records'] });
      void queryClient.invalidateQueries({ queryKey: ['presales-stats'] });
    },
  });
};

export const useDeleteRecord = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      axiosForBackend
        .delete(`/api/presales/records/${id}`)
        .then((response) => response.data as { id: string }),
    retry: false,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['presales-records'] });
      void queryClient.invalidateQueries({ queryKey: ['presales-stats'] });
    },
  });
};

export const analyzeDocFiles = async (
  files: File[],
  onProgress?: (percent: number, label: string) => void,
): Promise<AnalyzeDocResult> => {
  const dataloom = await getDataloom();
  const bucket = dataloom.storage.from(getDefaultBucketId());
  const uploaded: DocSourceFile[] = [];

  for (let index = 0; index < files.length; index += 1) {
    const file = files[index];
    onProgress?.(Math.round((index / files.length) * 40), `上传 ${file.name}`);
    const { data, error } = await bucket.uploadFile(file);
    if (error) throw error;
    uploaded.push({
      fileName: file.name,
      bucketId: data.bucket_id,
      filePath: data.file_path,
      downloadUrl: data.download_url,
    });
  }

  onProgress?.(45, '解析文档并提取字段');
  const response = await axiosForBackend.post<AnalyzeDocResult>(
    '/api/presales/docs/analyze',
    { files: uploaded },
  );
  onProgress?.(100, '识别完成');
  return response.data;
};

export const fetchAiContext = async (
  body: AiContextRequest,
): Promise<AiContextResponse> => {
  const response = await axiosForBackend.post('/api/presales/ai-context', body);
  return response.data;
};

export interface StreamAiOptions {
  context: string;
  question: string;
  mode: 'question' | 'solution';
  onDelta: (delta: string) => void;
}

/** 流式回答无新内容超过该时长即判断为停滞，避免用户无限等待 */
export const ANSWER_STREAM_IDLE_TIMEOUT_MS = 75_000;

/** 回答生成中断：保留已生成的部分内容，由页面提示可重新生成 */
export class AnswerStreamStalledError extends Error {
  readonly partial: string;

  constructor(partial: string, idleMs: number) {
    super(`回答生成超过 ${Math.round(idleMs / 1000)} 秒没有新内容，已中断`);
    this.name = 'AnswerStreamStalledError';
    this.partial = partial;
  }
}

const STALLED_SIGNAL = new Error('answer-stream-stalled');

const nextChunkWithTimeout = <T>(
  iterator: AsyncIterator<T>,
  idleMs: number,
): Promise<IteratorResult<T>> =>
  new Promise<IteratorResult<T>>((resolve, reject) => {
    const timer: ReturnType<typeof setTimeout> = setTimeout(
      () => reject(STALLED_SIGNAL),
      idleMs,
    );
    iterator.next().then(
      (value: IteratorResult<T>) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });

export const streamAiAnswer = async ({
  context,
  question,
  mode,
  onDelta,
}: StreamAiOptions): Promise<string> => {
  const input: PresalesAssistantAiInput = { context, question, mode };
  const stream = capabilityClient
    .load(AI_PLUGIN_ID)
    .callStream<PresalesAssistantAiOutput>('textGenerate', input);

  let result = '';
  const iterator: AsyncIterator<PresalesAssistantAiOutput> =
    stream[Symbol.asyncIterator]();
  try {
    for (;;) {
      const next: IteratorResult<PresalesAssistantAiOutput> =
        await nextChunkWithTimeout<PresalesAssistantAiOutput>(
          iterator,
          ANSWER_STREAM_IDLE_TIMEOUT_MS,
        );
      if (next.done === true) break;
      const delta = next.value.content ?? '';
      if (delta.length > 0) {
        result += delta;
        onDelta(delta);
      }
    }
  } catch (error) {
    await iterator.return?.();
    if (error === STALLED_SIGNAL) {
      throw new AnswerStreamStalledError(result, ANSWER_STREAM_IDLE_TIMEOUT_MS);
    }
    throw error;
  }
  return result;
};

export type { PresalesRecordSummary };

const fetchBoardLibrary = async (
  query: BoardLibraryQuery,
): Promise<BoardLibraryResponse> => {
  const keyword = query.keyword?.trim() ?? '';
  const response = await axiosForBackend.get('/api/presales/board-library', {
    params: {
      ...(keyword.length > 0 ? { keyword } : {}),
      ...(query.board ? { board: query.board } : {}),
      ...(query.category ? { category: query.category } : {}),
      page: query.page,
      pageSize: query.pageSize,
    },
  });
  return response.data;
};

export const useBoardLibrary = (query: BoardLibraryQuery) =>
  useQuery({
    queryKey: ['board-library', query],
    queryFn: () => fetchBoardLibrary(query),
  });

export const useSyncBoardLibrary = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () =>
      axiosForBackend
        .post('/api/presales/board-library/sync')
        .then((response) => response.data as BoardLibrarySyncResult),
    retry: false,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['board-library'] });
    },
  });
};

const fetchLinkCandidates = async (
  query: LinkCandidateListQuery,
): Promise<LinkCandidateListResponse> => {
  const keyword = query.keyword?.trim() ?? '';
  const response = await axiosForBackend.get(
    '/api/presales/link-candidates',
    {
      params: {
        ...(query.status ? { status: query.status } : {}),
        ...(keyword.length > 0 ? { keyword } : {}),
        page: query.page,
        pageSize: query.pageSize,
      },
    },
  );
  return response.data;
};

export const useLinkCandidates = (query: LinkCandidateListQuery) =>
  useQuery({
    queryKey: ['link-candidates', query],
    queryFn: () => fetchLinkCandidates(query),
  });

const fetchLinkCandidateSummary = async (): Promise<LinkCandidateSummary> => {
  const response = await axiosForBackend.get(
    '/api/presales/link-candidates/summary',
  );
  return response.data;
};

export const useLinkCandidateSummary = () =>
  useQuery({
    queryKey: ['link-candidate-summary'],
    queryFn: fetchLinkCandidateSummary,
  });

export const useApproveLinkCandidate = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: {
      id: string;
      body: ApproveLinkCandidateRequest;
    }) =>
      axiosForBackend
        .post(`/api/presales/link-candidates/${input.id}/approve`, input.body)
        .then(() => undefined),
    retry: false,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['link-candidates'] });
      void queryClient.invalidateQueries({
        queryKey: ['link-candidate-summary'],
      });
      void queryClient.invalidateQueries({ queryKey: ['presales-docs'] });
      void queryClient.invalidateQueries({ queryKey: ['presales-stats'] });
    },
  });
};

export const useRejectLinkCandidate = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      axiosForBackend
        .post(`/api/presales/link-candidates/${id}/reject`)
        .then(() => undefined),
    retry: false,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['link-candidates'] });
      void queryClient.invalidateQueries({
        queryKey: ['link-candidate-summary'],
      });
    },
  });
};
