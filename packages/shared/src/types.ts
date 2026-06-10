import type { AttrType, LinkType, ProjectRole, ReqStatus } from './constants.js';

export interface UserDto {
  id: string;
  email: string;
  displayName: string;
  isAdmin: boolean;
  createdAt: string;
}

export interface ProjectDto {
  id: string;
  name: string;
  prefix: string;
  description: string | null;
  createdAt: string;
  myRole: ProjectRole | null;
  requirementCount?: number;
}

export interface ProjectMemberDto {
  userId: string;
  email: string;
  displayName: string;
  role: ProjectRole;
}

export interface AttributeDefinitionDto {
  id: string;
  projectId: string;
  name: string;
  key: string;
  type: AttrType;
  options: string[] | null;
  required: boolean;
  position: number;
}

export interface RequirementDto {
  id: string;
  projectId: string;
  key: string;
  keyNumber: number;
  title: string;
  description: string;
  status: ReqStatus;
  attributes: Record<string, unknown>;
  currentVersion: number;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
  createdBy?: { id: string; displayName: string };
}

export interface RequirementVersionDto {
  id: string;
  requirementId: string;
  version: number;
  title: string;
  description: string;
  status: ReqStatus;
  attributes: Record<string, unknown>;
  changedAt: string;
  changeNote: string | null;
  changedBy: { id: string; displayName: string };
}

export interface LinkDto {
  id: string;
  type: LinkType;
  source: { id: string; key: string; title: string; status: ReqStatus };
  target: { id: string; key: string; title: string; status: ReqStatus };
  createdAt: string;
}

export interface BaselineDto {
  id: string;
  projectId: string;
  name: string;
  description: string | null;
  createdAt: string;
  createdBy: { id: string; displayName: string };
  itemCount: number;
}

export interface FieldDiff {
  field: string;
  from: unknown;
  to: unknown;
}

export interface VersionDiffDto {
  requirementId: string;
  fromVersion: number;
  toVersion: number;
  changes: FieldDiff[];
}

export interface BaselineCompareEntry {
  requirementId: string;
  key: string;
  title: string;
  fromVersion?: number;
  toVersion?: number;
}

export interface BaselineCompareDto {
  added: BaselineCompareEntry[];
  removed: BaselineCompareEntry[];
  changed: BaselineCompareEntry[];
  unchangedCount: number;
}

export interface MatrixCell {
  linkId: string;
  type: LinkType;
}

export interface TraceabilityMatrixDto {
  rows: { id: string; key: string; title: string; status: ReqStatus; covered: boolean }[];
  columns: { id: string; key: string; title: string; status: ReqStatus }[];
  /** cells[rowId][colId] -> links from row(source) to column(target) */
  cells: Record<string, Record<string, MatrixCell[]>>;
  coveragePercent: number;
}

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface ImportColumnInfo {
  header: string;
  suggestedField: string | null;
  samples: string[];
}

export interface ImportRowIssue {
  row: number;
  message: string;
}

export interface ImportPreviewDto {
  columns: ImportColumnInfo[];
  totalRows: number;
  createCount: number;
  updateCount: number;
  issues: ImportRowIssue[];
}

export interface ImportResultDto {
  created: number;
  updated: number;
  skipped: number;
  errors: ImportRowIssue[];
}

export interface ApiError {
  error: { code: string; message: string; details?: unknown };
}
