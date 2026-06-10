import type {
  AttributeDefinitionDto,
  BaselineCompareDto,
  BaselineDto,
  CreateBaselineInput,
  CreateLinkInput,
  CreateRequirementInput,
  ImportResultDto,
  LinkDto,
  Paginated,
  ProjectDto,
  ProjectMemberDto,
  RequirementDto,
  RequirementVersionDto,
  TraceabilityMatrixDto,
  UpdateRequirementInput,
  UserDto,
  VersionDiffDto,
} from '@req/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './client';

// ---------- projects ----------

export function useProjects() {
  return useQuery({
    queryKey: ['projects'],
    queryFn: () => api<{ items: ProjectDto[] }>('/api/v1/projects'),
  });
}

export function useProject(projectId: string) {
  return useQuery({
    queryKey: ['projects', projectId],
    queryFn: () => api<{ project: ProjectDto }>(`/api/v1/projects/${projectId}`),
  });
}

export function useCreateProject() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { name: string; prefix: string; description?: string }) =>
      api<{ project: ProjectDto }>('/api/v1/projects', {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['projects'] }),
  });
}

export function useMembers(projectId: string) {
  return useQuery({
    queryKey: ['projects', projectId, 'members'],
    queryFn: () => api<{ items: ProjectMemberDto[] }>(`/api/v1/projects/${projectId}/members`),
  });
}

export function useUsers() {
  return useQuery({
    queryKey: ['users'],
    queryFn: () => api<{ items: UserDto[] }>('/api/v1/users'),
  });
}

// ---------- attributes ----------

export function useAttributes(projectId: string) {
  return useQuery({
    queryKey: ['projects', projectId, 'attributes'],
    queryFn: () =>
      api<{ items: AttributeDefinitionDto[] }>(`/api/v1/projects/${projectId}/attributes`),
  });
}

// ---------- requirements ----------

export interface ReqFilters {
  status?: string;
  search?: string;
  page?: number;
  pageSize?: number;
  sort?: string;
  order?: string;
}

export function useRequirements(projectId: string, filters: ReqFilters) {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(filters)) {
    if (v !== undefined && v !== '') params.set(k, String(v));
  }
  return useQuery({
    queryKey: ['projects', projectId, 'requirements', filters],
    queryFn: () =>
      api<Paginated<RequirementDto>>(
        `/api/v1/projects/${projectId}/requirements?${params.toString()}`,
      ),
  });
}

export function useRequirement(projectId: string, idOrKey: string) {
  return useQuery({
    queryKey: ['projects', projectId, 'requirement', idOrKey],
    queryFn: () =>
      api<{ requirement: RequirementDto }>(
        `/api/v1/projects/${projectId}/requirements/${idOrKey}`,
      ),
  });
}

export function useCreateRequirement(projectId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateRequirementInput) =>
      api<{ requirement: RequirementDto }>(`/api/v1/projects/${projectId}/requirements`, {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    onSuccess: () =>
      qc.invalidateQueries({ queryKey: ['projects', projectId, 'requirements'] }),
  });
}

export function useUpdateRequirement(projectId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ idOrKey, ...body }: UpdateRequirementInput & { idOrKey: string }) =>
      api<{ requirement: RequirementDto }>(
        `/api/v1/projects/${projectId}/requirements/${idOrKey}`,
        { method: 'PATCH', body: JSON.stringify(body) },
      ),
    onSuccess: (_data, vars) => {
      qc.invalidateQueries({ queryKey: ['projects', projectId, 'requirements'] });
      qc.invalidateQueries({ queryKey: ['projects', projectId, 'requirement', vars.idOrKey] });
      qc.invalidateQueries({ queryKey: ['projects', projectId, 'versions'] });
    },
  });
}

export function useDeleteRequirement(projectId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (idOrKey: string) =>
      api(`/api/v1/projects/${projectId}/requirements/${idOrKey}`, { method: 'DELETE' }),
    onSuccess: () =>
      qc.invalidateQueries({ queryKey: ['projects', projectId, 'requirements'] }),
  });
}

export function useVersions(projectId: string, idOrKey: string) {
  return useQuery({
    queryKey: ['projects', projectId, 'versions', idOrKey],
    queryFn: () =>
      api<{ items: RequirementVersionDto[] }>(
        `/api/v1/projects/${projectId}/requirements/${idOrKey}/versions`,
      ),
  });
}

export function useVersionDiff(
  projectId: string,
  idOrKey: string,
  from: number | null,
  to: number | null,
) {
  return useQuery({
    queryKey: ['projects', projectId, 'diff', idOrKey, from, to],
    enabled: from !== null && to !== null && from !== to,
    queryFn: () =>
      api<{ diff: VersionDiffDto }>(
        `/api/v1/projects/${projectId}/requirements/${idOrKey}/diff?from=${from}&to=${to}`,
      ),
  });
}

// ---------- links ----------

export function useRequirementLinks(projectId: string, idOrKey: string) {
  return useQuery({
    queryKey: ['projects', projectId, 'links', idOrKey],
    queryFn: () =>
      api<{ items: LinkDto[] }>(`/api/v1/projects/${projectId}/requirements/${idOrKey}/links`),
  });
}

export function useCreateLink(projectId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateLinkInput) =>
      api<{ link: LinkDto }>(`/api/v1/projects/${projectId}/links`, {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['projects', projectId, 'links'] });
      qc.invalidateQueries({ queryKey: ['projects', projectId, 'matrix'] });
    },
  });
}

export function useDeleteLink(projectId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (linkId: string) =>
      api(`/api/v1/projects/${projectId}/links/${linkId}`, { method: 'DELETE' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['projects', projectId, 'links'] });
      qc.invalidateQueries({ queryKey: ['projects', projectId, 'matrix'] });
    },
  });
}

export function useMatrix(projectId: string, linkType: string | null) {
  const qs = linkType ? `?linkType=${linkType}` : '';
  return useQuery({
    queryKey: ['projects', projectId, 'matrix', linkType],
    queryFn: () =>
      api<{ matrix: TraceabilityMatrixDto }>(
        `/api/v1/projects/${projectId}/traceability-matrix${qs}`,
      ),
  });
}

// ---------- baselines ----------

export function useBaselines(projectId: string) {
  return useQuery({
    queryKey: ['projects', projectId, 'baselines'],
    queryFn: () => api<{ items: BaselineDto[] }>(`/api/v1/projects/${projectId}/baselines`),
  });
}

export interface BaselineItemDto {
  requirementId: string;
  key: string;
  version: number;
  title: string;
  description: string;
  status: string;
  attributes: Record<string, unknown>;
}

export function useBaseline(projectId: string, baselineId: string) {
  return useQuery({
    queryKey: ['projects', projectId, 'baselines', baselineId],
    queryFn: () =>
      api<{ baseline: BaselineDto; items: BaselineItemDto[] }>(
        `/api/v1/projects/${projectId}/baselines/${baselineId}`,
      ),
  });
}

export function useCreateBaseline(projectId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateBaselineInput) =>
      api<{ baseline: BaselineDto }>(`/api/v1/projects/${projectId}/baselines`, {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['projects', projectId, 'baselines'] }),
  });
}

export function useBaselineCompare(projectId: string, baselineId: string, otherId: string) {
  return useQuery({
    queryKey: ['projects', projectId, 'baseline-compare', baselineId, otherId],
    queryFn: () =>
      api<{ compare: BaselineCompareDto }>(
        `/api/v1/projects/${projectId}/baselines/${baselineId}/compare/${otherId}`,
      ),
  });
}

// ---------- import ----------

export async function importPreview(projectId: string, file: File) {
  const form = new FormData();
  form.append('file', file);
  return api<{ preview: import('@req/shared').ImportPreviewDto }>(
    `/api/v1/projects/${projectId}/import/preview`,
    { method: 'POST', body: form },
  );
}

export async function importCommit(
  projectId: string,
  file: File,
  mapping: { columns: Record<string, string>; mode: string },
) {
  const form = new FormData();
  form.append('mapping', JSON.stringify(mapping));
  form.append('file', file);
  return api<{ result: ImportResultDto }>(`/api/v1/projects/${projectId}/import/commit`, {
    method: 'POST',
    body: form,
  });
}
