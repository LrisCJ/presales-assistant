import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { axiosForBackend } from '@lark-apaas/client-toolkit/utils/getAxiosForBackend';

import type {
  ApproveCatalogCandidateRequest,
  CatalogAuditResponse,
  CatalogCandidate,
  CatalogScanResult,
} from '@shared/api.interface';

const AUDIT_KEY = ['catalog-audit'];

export const useCatalogAudit = () =>
  useQuery({
    queryKey: AUDIT_KEY,
    queryFn: async (): Promise<CatalogAuditResponse> => {
      const response = await axiosForBackend.get('/api/catalog/audit');
      if (response.status === 403) {
        throw new Error('没有查看产品对账的权限');
      }
      return response.data as CatalogAuditResponse;
    },
  });

export const useCatalogScan = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (): Promise<CatalogScanResult> => {
      const response = await axiosForBackend.post('/api/catalog/scan', {});
      return response.data as CatalogScanResult;
    },
    retry: false,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: AUDIT_KEY });
    },
  });
};

export const useApproveCatalogCandidate = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      id: string;
      body: ApproveCatalogCandidateRequest;
    }): Promise<CatalogCandidate> => {
      const response = await axiosForBackend.post(
        `/api/catalog/candidates/${input.id}/approve`,
        input.body,
      );
      return response.data as CatalogCandidate;
    },
    retry: false,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: AUDIT_KEY });
    },
  });
};

export const useRejectCatalogCandidate = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      id: string;
      note?: string;
    }): Promise<CatalogCandidate> => {
      const response = await axiosForBackend.post(
        `/api/catalog/candidates/${input.id}/reject`,
        { note: input.note },
      );
      return response.data as CatalogCandidate;
    },
    retry: false,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: AUDIT_KEY });
    },
  });
};
