import type { Prisma, PrismaClient, Requirement } from '@prisma/client';
import type { CreateRequirementInput, UpdateRequirementInput } from '@req/shared';
import { canTransition, formatReqKey } from '@req/shared';
import { validateAttributes } from '../../lib/attributes.js';
import { audit } from '../../lib/audit.js';
import { badRequest, notFound } from '../../plugins/errors.js';

/**
 * Atomically reserves `count` key numbers for a project by bumping its
 * counter under a row lock. Returns the first reserved number.
 */
export async function reserveKeyNumbers(
  tx: Prisma.TransactionClient,
  projectId: string,
  count: number,
): Promise<number> {
  const rows = await tx.$queryRaw<{ req_counter: number }[]>`
    UPDATE projects SET "reqCounter" = "reqCounter" + ${count}
    WHERE id = ${projectId}::text
    RETURNING "reqCounter" AS req_counter
  `;
  const last = rows[0]?.req_counter;
  if (last === undefined) throw notFound('Project');
  return last - count + 1;
}

export async function createRequirement(
  prisma: PrismaClient,
  projectId: string,
  userId: string,
  input: CreateRequirementInput,
): Promise<Requirement> {
  const [project, defs] = await Promise.all([
    prisma.project.findUnique({ where: { id: projectId } }),
    prisma.attributeDefinition.findMany({ where: { projectId } }),
  ]);
  if (!project) throw notFound('Project');
  const attributes = validateAttributes(defs, input.attributes ?? {});

  return prisma.$transaction(async (tx) => {
    const keyNumber = await reserveKeyNumbers(tx, projectId, 1);
    const requirement = await tx.requirement.create({
      data: {
        projectId,
        keyNumber,
        key: formatReqKey(project.prefix, keyNumber),
        title: input.title,
        description: input.description ?? '',
        status: input.status ?? 'DRAFT',
        attributes: attributes as Prisma.InputJsonValue,
        currentVersion: 1,
        createdById: userId,
      },
    });
    await tx.requirementVersion.create({
      data: {
        requirementId: requirement.id,
        version: 1,
        title: requirement.title,
        description: requirement.description,
        status: requirement.status,
        attributes: attributes as Prisma.InputJsonValue,
        changedById: userId,
        changeNote: 'Created',
      },
    });
    await audit(tx, {
      userId,
      projectId,
      action: 'requirement.create',
      entityId: requirement.id,
      meta: { key: requirement.key },
    });
    return requirement;
  });
}

export async function updateRequirement(
  prisma: PrismaClient,
  projectId: string,
  requirementId: string,
  userId: string,
  input: UpdateRequirementInput,
): Promise<Requirement> {
  const current = await prisma.requirement.findFirst({
    where: { id: requirementId, projectId },
  });
  if (!current || current.deletedAt) throw notFound('Requirement');

  const next = {
    title: input.title ?? current.title,
    description: input.description ?? current.description,
    status: input.status ?? current.status,
    attributes:
      input.attributes !== undefined
        ? input.attributes
        : (current.attributes as Record<string, unknown>),
  };

  if (input.status && input.status !== current.status) {
    if (!canTransition(current.status, input.status)) {
      throw badRequest(`Cannot transition from ${current.status} to ${input.status}`);
    }
  }

  const defs = await prisma.attributeDefinition.findMany({ where: { projectId } });
  const attributes = validateAttributes(defs, next.attributes);

  const noChange =
    next.title === current.title &&
    next.description === current.description &&
    next.status === current.status &&
    JSON.stringify(attributes) === JSON.stringify(current.attributes);
  if (noChange) return current;

  return prisma.$transaction(async (tx) => {
    const newVersion = current.currentVersion + 1;
    const updated = await tx.requirement.update({
      where: { id: requirementId },
      data: {
        title: next.title,
        description: next.description,
        status: next.status,
        attributes: attributes as Prisma.InputJsonValue,
        currentVersion: newVersion,
      },
    });
    await tx.requirementVersion.create({
      data: {
        requirementId,
        version: newVersion,
        title: updated.title,
        description: updated.description,
        status: updated.status,
        attributes: attributes as Prisma.InputJsonValue,
        changedById: userId,
        changeNote: input.changeNote ?? null,
      },
    });
    await audit(tx, {
      userId,
      projectId,
      action: 'requirement.update',
      entityId: requirementId,
      meta: { version: newVersion },
    });
    return updated;
  });
}

export async function softDeleteRequirement(
  prisma: PrismaClient,
  projectId: string,
  requirementId: string,
  userId: string,
): Promise<void> {
  const current = await prisma.requirement.findFirst({
    where: { id: requirementId, projectId },
  });
  if (!current || current.deletedAt) throw notFound('Requirement');
  await prisma.requirement.update({
    where: { id: requirementId },
    data: { deletedAt: new Date() },
  });
  await audit(prisma, {
    userId,
    projectId,
    action: 'requirement.delete',
    entityId: requirementId,
    meta: { key: current.key },
  });
}

/** Resolves a requirement by uuid or by display key like "REQ-042". */
export async function findRequirement(
  prisma: PrismaClient,
  projectId: string,
  idOrKey: string,
): Promise<Requirement | null> {
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(idOrKey);
  if (isUuid) {
    return prisma.requirement.findFirst({ where: { id: idOrKey, projectId } });
  }
  return prisma.requirement.findFirst({
    where: { projectId, key: { equals: idOrKey, mode: 'insensitive' } },
  });
}

export function toRequirementDto(r: Requirement & { createdBy?: { id: string; displayName: string } }) {
  return {
    id: r.id,
    projectId: r.projectId,
    key: r.key,
    keyNumber: r.keyNumber,
    title: r.title,
    description: r.description,
    status: r.status,
    attributes: r.attributes as Record<string, unknown>,
    currentVersion: r.currentVersion,
    deletedAt: r.deletedAt?.toISOString() ?? null,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
    ...(r.createdBy ? { createdBy: r.createdBy } : {}),
  };
}
