import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { capabilityClient } from '@lark-apaas/client-toolkit';
import { axiosForBackend } from '@lark-apaas/client-toolkit/utils/getAxiosForBackend';

import type {
  AiContextRequest,
  AiContextResponse,
  CreateDocRequest,
  CreateRecordRequest,
  DocListQuery,
  DocListResponse,
  PresalesDoc,
  PresalesRecord,
  PresalesRecordSummary,
  PresalesStats,
  RecordListQuery,
  RecordListResponse,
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
  for await (const chunk of stream) {
    const delta = chunk.content ?? '';
    if (delta.length > 0) {
      result += delta;
      onDelta(delta);
    }
  }
  return result;
};

export type { PresalesRecordSummary };
