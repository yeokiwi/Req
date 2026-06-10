import { z } from 'zod';
import { ATTR_TYPES, LINK_TYPES, PROJECT_ROLES, REQ_STATUSES } from './constants.js';

// ---------- auth / users ----------

export const registerSchema = z.object({
  email: z.string().email().max(254),
  password: z.string().min(8).max(128),
  displayName: z.string().min(1).max(100),
});

export const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

export const updateUserSchema = z.object({
  displayName: z.string().min(1).max(100).optional(),
  isAdmin: z.boolean().optional(),
  password: z.string().min(8).max(128).optional(),
});

// ---------- projects ----------

export const createProjectSchema = z.object({
  name: z.string().min(1).max(200),
  prefix: z
    .string()
    .min(1)
    .max(10)
    .regex(/^[A-Z][A-Z0-9]*$/, 'Prefix must be uppercase letters/digits, starting with a letter'),
  description: z.string().max(2000).optional(),
});

export const updateProjectSchema = z.object({
  name: z.string().min(1).max(200).optional(),
  description: z.string().max(2000).nullable().optional(),
});

export const memberRoleSchema = z.object({
  role: z.enum(PROJECT_ROLES),
});

// ---------- attribute definitions ----------

export const createAttributeSchema = z.object({
  name: z.string().min(1).max(100),
  key: z
    .string()
    .min(1)
    .max(50)
    .regex(/^[a-z][a-z0-9_]*$/, 'Key must be lowercase snake_case'),
  type: z.enum(ATTR_TYPES),
  options: z.array(z.string().min(1)).max(100).optional(),
  required: z.boolean().optional().default(false),
  position: z.number().int().min(0).optional().default(0),
});

export const updateAttributeSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  options: z.array(z.string().min(1)).max(100).optional(),
  required: z.boolean().optional(),
  position: z.number().int().min(0).optional(),
});

// ---------- requirements ----------

export const attributeValuesSchema = z.record(z.unknown());

export const createRequirementSchema = z.object({
  title: z.string().min(1).max(500),
  description: z.string().max(100_000).optional().default(''),
  status: z.enum(REQ_STATUSES).optional().default('DRAFT'),
  attributes: attributeValuesSchema.optional().default({}),
});

export const updateRequirementSchema = z.object({
  title: z.string().min(1).max(500).optional(),
  description: z.string().max(100_000).optional(),
  status: z.enum(REQ_STATUSES).optional(),
  attributes: attributeValuesSchema.optional(),
  changeNote: z.string().max(1000).optional(),
});

export const listRequirementsQuerySchema = z.object({
  status: z.enum(REQ_STATUSES).optional(),
  search: z.string().max(200).optional(),
  page: z.coerce.number().int().min(1).optional().default(1),
  pageSize: z.coerce.number().int().min(1).max(200).optional().default(50),
  sort: z.enum(['key', 'title', 'status', 'updatedAt']).optional().default('key'),
  order: z.enum(['asc', 'desc']).optional().default('asc'),
  includeDeleted: z.coerce.boolean().optional().default(false),
});

// ---------- links ----------

export const createLinkSchema = z.object({
  sourceId: z.string().uuid(),
  targetId: z.string().uuid(),
  type: z.enum(LINK_TYPES),
});

// ---------- baselines ----------

export const createBaselineSchema = z.object({
  name: z.string().min(1).max(200),
  description: z.string().max(2000).optional(),
  /** Explicit selection; when omitted, all active (non-deleted, non-obsolete) requirements are included. */
  requirementIds: z.array(z.string().uuid()).optional(),
});

// ---------- import ----------

export const importMappingSchema = z.object({
  /** Maps spreadsheet column header -> target field ("key" | "title" | "description" | "status" | "attr:<key>") */
  columns: z.record(z.string()),
  mode: z.enum(['skip-invalid', 'all-or-nothing']).optional().default('skip-invalid'),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type CreateProjectInput = z.infer<typeof createProjectSchema>;
export type UpdateProjectInput = z.infer<typeof updateProjectSchema>;
export type CreateAttributeInput = z.infer<typeof createAttributeSchema>;
export type UpdateAttributeInput = z.infer<typeof updateAttributeSchema>;
export type CreateRequirementInput = z.infer<typeof createRequirementSchema>;
export type UpdateRequirementInput = z.infer<typeof updateRequirementSchema>;
export type ListRequirementsQuery = z.infer<typeof listRequirementsQuerySchema>;
export type CreateLinkInput = z.infer<typeof createLinkSchema>;
export type CreateBaselineInput = z.infer<typeof createBaselineSchema>;
export type ImportMapping = z.infer<typeof importMappingSchema>;
