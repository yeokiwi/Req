export const REQ_STATUSES = [
  'DRAFT',
  'APPROVED',
  'IMPLEMENTED',
  'VERIFIED',
  'OBSOLETE',
] as const;
export type ReqStatus = (typeof REQ_STATUSES)[number];

/**
 * Allowed status transitions. Forward along the lifecycle, one step backward,
 * any state may become OBSOLETE, and OBSOLETE can be reactivated to DRAFT.
 */
export const STATUS_TRANSITIONS: Record<ReqStatus, ReqStatus[]> = {
  DRAFT: ['APPROVED', 'OBSOLETE'],
  APPROVED: ['IMPLEMENTED', 'DRAFT', 'OBSOLETE'],
  IMPLEMENTED: ['VERIFIED', 'APPROVED', 'OBSOLETE'],
  VERIFIED: ['IMPLEMENTED', 'OBSOLETE'],
  OBSOLETE: ['DRAFT'],
};

export function canTransition(from: ReqStatus, to: ReqStatus): boolean {
  return from === to || STATUS_TRANSITIONS[from].includes(to);
}

export const LINK_TYPES = [
  'DEPENDS_ON',
  'IMPLEMENTS',
  'VERIFIES',
  'RELATES_TO',
] as const;
export type LinkType = (typeof LINK_TYPES)[number];

export const LINK_TYPE_LABELS: Record<LinkType, { forward: string; reverse: string }> = {
  DEPENDS_ON: { forward: 'depends on', reverse: 'is depended on by' },
  IMPLEMENTS: { forward: 'implements', reverse: 'is implemented by' },
  VERIFIES: { forward: 'verifies', reverse: 'is verified by' },
  RELATES_TO: { forward: 'relates to', reverse: 'relates to' },
};

export const PROJECT_ROLES = ['VIEWER', 'EDITOR', 'ADMIN'] as const;
export type ProjectRole = (typeof PROJECT_ROLES)[number];

const ROLE_ORDER: Record<ProjectRole, number> = { VIEWER: 0, EDITOR: 1, ADMIN: 2 };

export function roleAtLeast(role: ProjectRole, min: ProjectRole): boolean {
  return ROLE_ORDER[role] >= ROLE_ORDER[min];
}

export const ATTR_TYPES = [
  'TEXT',
  'NUMBER',
  'SELECT',
  'MULTI_SELECT',
  'DATE',
  'BOOLEAN',
] as const;
export type AttrType = (typeof ATTR_TYPES)[number];

export function formatReqKey(prefix: string, keyNumber: number): string {
  return `${prefix}-${String(keyNumber).padStart(3, '0')}`;
}

/** Parses "REQ-042" into { prefix: "REQ", keyNumber: 42 }; returns null if not a key. */
export function parseReqKey(key: string): { prefix: string; keyNumber: number } | null {
  const m = /^([A-Z][A-Z0-9]*)-(\d+)$/.exec(key.trim().toUpperCase());
  if (!m) return null;
  return { prefix: m[1]!, keyNumber: parseInt(m[2]!, 10) };
}
