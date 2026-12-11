import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { axiosForBackend } from '@lark-apaas/client-toolkit/utils/getAxiosForBackend';

import type {
  CreateCustomProjectItemRequest,
  CustomAccessoryDraft,
  CreateCustomProjectRequest,
  CustomAccessoryCandidate,
  CustomAccessoryListResponse,
  CustomAccessoryQuery,
  CustomCandidateStatus,
  CustomFavoriteItem,
  CustomProject,
  CustomProjectListResponse,
  CustomProjectStatus,
  CustomScanRequest,
  CustomScanResponse,
  CustomSearchResponse,
  ToggleCustomFavoriteRequest,
  ToggleCustomFavoriteResponse,
  UpdateCustomProjectRequest,
} from '@shared/api.interface';

export interface CustomProjectQuery {
  status?: CustomProjectStatus;
  keyword?: string;
  limit?: number;
}

const fetchSearch = async (keyword: string): Promise<CustomSearchResponse> => {
  const response = await axiosForBackend.get('/api/custom/search', {
    params: { q: keyword },
  });
  return response.data;
};

const fetchAccessories = async (
  query: CustomAccessoryQuery,
): Promise<CustomAccessoryListResponse> => {
  const response = await axiosForBackend.get('/api/custom/accessories', {
    params: query,
  });
  return response.data;
};

const fetchCandidates = async (
  status: CustomCandidateStatus,
): Promise<CustomAccessoryCandidate[]> => {
  const response = await axiosForBackend.get('/api/custom/accessories/candidates', {
    params: { status },
  });
  return response.data;
};

const fetchFavorites = async (): Promise<CustomFavoriteItem[]> => {
  const response = await axiosForBackend.get('/api/custom/favorites');
  return response.data;
};

const fetchProjects = async (query: CustomProjectQuery): Promise<CustomProjectListResponse> => {
  const response = await axiosForBackend.get('/api/custom/projects', { params: query });
  return response.data;
};

const fetchProject = async (id: string): Promise<CustomProject> => {
  const response = await axiosForBackend.get(`/api/custom/projects/${id}`);
  return response.data;
};

export const useCustomSearch = (keyword: string) =>
  useQuery({
    queryKey: ['custom-search', keyword],
    queryFn: () => fetchSearch(keyword),
    enabled: keyword.trim().length > 0,
  });

export const useCustomAccessories = (query: CustomAccessoryQuery) =>
  useQuery({
    queryKey: ['custom-accessories', query],
    queryFn: () => fetchAccessories(query),
  });

export const useCustomCandidates = (status: CustomCandidateStatus) =>
  useQuery({
    queryKey: ['custom-candidates', status],
    queryFn: () => fetchCandidates(status),
  });

export const useCustomFavorites = () =>
  useQuery({ queryKey: ['custom-favorites'], queryFn: fetchFavorites });

export const useCustomProjects = (query: CustomProjectQuery) =>
  useQuery({
    queryKey: ['custom-projects', query],
    queryFn: () => fetchProjects(query),
  });

export const useCustomProject = (id: string | null) =>
  useQuery({
    queryKey: ['custom-project', id],
    queryFn: () => fetchProject(id ?? ''),
    enabled: Boolean(id),
  });

export const useCustomScan = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: CustomScanRequest): Promise<CustomScanResponse> => {
      const response = await axiosForBackend.post('/api/custom/accessories/scan', body);
      return response.data;
    },
    retry: false,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['custom-candidates'] });
      queryClient.invalidateQueries({ queryKey: ['custom-accessories'] });
    },
  });
};

export const useApproveCandidate = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (
      input: string | { id: string; items?: CustomAccessoryDraft[] },
    ): Promise<{ candidate: CustomAccessoryCandidate; imported: number }> => {
      const id = typeof input === 'string' ? input : input.id;
      const body =
        typeof input === 'string' || !input.items ? {} : { items: input.items };
      const response = await axiosForBackend.post(
        `/api/custom/accessories/candidates/${id}/approve`,
        body,
      );
      return response.data;
    },
    retry: false,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['custom-candidates'] });
      queryClient.invalidateQueries({ queryKey: ['custom-accessories'] });
    },
  });
};

export const useRejectCandidate = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { id: string; note?: string }): Promise<CustomAccessoryCandidate> => {
      const response = await axiosForBackend.post(
        `/api/custom/accessories/candidates/${input.id}/reject`,
        { note: input.note },
      );
      return response.data;
    },
    retry: false,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['custom-candidates'] }),
  });
};

export const useToggleFavorite = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (
      body: ToggleCustomFavoriteRequest,
    ): Promise<ToggleCustomFavoriteResponse> => {
      const response = await axiosForBackend.post('/api/custom/favorites', body);
      return response.data;
    },
    retry: false,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['custom-favorites'] });
      queryClient.invalidateQueries({ queryKey: ['custom-search'] });
    },
  });
};

export const useCreateProject = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: CreateCustomProjectRequest): Promise<CustomProject> => {
      const response = await axiosForBackend.post('/api/custom/projects', body);
      return response.data;
    },
    retry: false,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['custom-projects'] }),
  });
};

export const useUpdateProject = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      id: string;
      patch: UpdateCustomProjectRequest;
    }): Promise<CustomProject> => {
      const response = await axiosForBackend.patch(
        `/api/custom/projects/${input.id}`,
        input.patch,
      );
      return response.data;
    },
    retry: false,
    onSuccess: (project: CustomProject) => {
      queryClient.invalidateQueries({ queryKey: ['custom-projects'] });
      queryClient.invalidateQueries({ queryKey: ['custom-project', project.id] });
    },
  });
};

export const useDeleteProject = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string): Promise<{ deleted: boolean }> => {
      const response = await axiosForBackend.delete(`/api/custom/projects/${id}`);
      return response.data;
    },
    retry: false,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['custom-projects'] }),
  });
};

export const useAddProjectItems = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      projectId: string;
      items: CreateCustomProjectItemRequest[];
    }): Promise<CustomProject> => {
      const body = { items: input.items };
      const response = await axiosForBackend.post(
        `/api/custom/projects/${input.projectId}/items`,
        body,
      );
      return response.data;
    },
    retry: false,
    onSuccess: (project: CustomProject) => {
      queryClient.invalidateQueries({ queryKey: ['custom-projects'] });
      queryClient.invalidateQueries({ queryKey: ['custom-project', project.id] });
    },
  });
};

export const useRemoveProjectItem = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      projectId: string;
      itemId: string;
    }): Promise<CustomProject> => {
      const response = await axiosForBackend.delete(
        `/api/custom/projects/${input.projectId}/items/${input.itemId}`,
      );
      return response.data;
    },
    retry: false,
    onSuccess: (project: CustomProject) => {
      queryClient.invalidateQueries({ queryKey: ['custom-projects'] });
      queryClient.invalidateQueries({ queryKey: ['custom-project', project.id] });
    },
  });
};
