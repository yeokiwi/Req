import type { Prisma } from '@prisma/client';
import {
  createRequirementSchema,
  listRequirementsQuerySchema,
  updateRequirementSchema,
} from '@req/shared';
import type { FastifyInstance } from 'fastify';
import { diffSnapshots } from '../../lib/diff.js';
import { requireProjectRole } from '../../lib/rbac.js';
import { badRequest, notFound } from '../../plugins/errors.js';
import {
  createRequirement,
  findRequirement,
  softDeleteRequirement,
  toRequirementDto,
  updateRequirement,
} from './service.js';

function toVersionDto(v: {
  id: string;
  requirementId: string;
  version: number;
  title: string;
  description: string;
  status: string;
  attributes: unknown;
  changedAt: Date;
  changeNote: string | null;
  changedBy: { id: string; displayName: string };
}) {
  return {
    id: v.id,
    requirementId: v.requirementId,
    version: v.version,
    title: v.title,
    description: v.description,
    status: v.status,
    attributes: v.attributes as Record<string, unknown>,
    changedAt: v.changedAt.toISOString(),
    changeNote: v.changeNote,
    changedBy: v.changedBy,
  };
}

export async function requirementRoutes(app: FastifyInstance) {
  app.addHook('onRequest', app.authenticate);

  app.get(
    '/projects/:projectId/requirements',
    { preHandler: requireProjectRole('VIEWER') },
    async (request) => {
      const { projectId } = request.params as { projectId: string };
      const q = listRequirementsQuerySchema.parse(request.query);

      const where: Prisma.RequirementWhereInput = {
        projectId,
        ...(q.includeDeleted ? {} : { deletedAt: null }),
        ...(q.status ? { status: q.status } : {}),
        ...(q.search
          ? {
              OR: [
                { key: { contains: q.search, mode: 'insensitive' } },
                { title: { contains: q.search, mode: 'insensitive' } },
              ],
            }
          : {}),
      };

      const orderBy: Prisma.RequirementOrderByWithRelationInput =
        q.sort === 'key' ? { keyNumber: q.order } : { [q.sort]: q.order };

      const [items, total] = await Promise.all([
        app.prisma.requirement.findMany({
          where,
          orderBy,
          skip: (q.page - 1) * q.pageSize,
          take: q.pageSize,
          include: { createdBy: { select: { id: true, displayName: true } } },
        }),
        app.prisma.requirement.count({ where }),
      ]);
      return { items: items.map(toRequirementDto), total, page: q.page, pageSize: q.pageSize };
    },
  );

  app.post(
    '/projects/:projectId/requirements',
    { preHandler: requireProjectRole('EDITOR') },
    async (request, reply) => {
      const { projectId } = request.params as { projectId: string };
      const body = createRequirementSchema.parse(request.body);
      const requirement = await createRequirement(app.prisma, projectId, request.authUser.id, body);
      return reply.status(201).send({ requirement: toRequirementDto(requirement) });
    },
  );

  app.get(
    '/projects/:projectId/requirements/:reqId',
    { preHandler: requireProjectRole('VIEWER') },
    async (request) => {
      const { projectId, reqId } = request.params as { projectId: string; reqId: string };
      const requirement = await findRequirement(app.prisma, projectId, reqId);
      if (!requirement) throw notFound('Requirement');
      return { requirement: toRequirementDto(requirement) };
    },
  );

  app.patch(
    '/projects/:projectId/requirements/:reqId',
    { preHandler: requireProjectRole('EDITOR') },
    async (request) => {
      const { projectId, reqId } = request.params as { projectId: string; reqId: string };
      const body = updateRequirementSchema.parse(request.body);
      const existing = await findRequirement(app.prisma, projectId, reqId);
      if (!existing) throw notFound('Requirement');
      const requirement = await updateRequirement(
        app.prisma,
        projectId,
        existing.id,
        request.authUser.id,
        body,
      );
      return { requirement: toRequirementDto(requirement) };
    },
  );

  app.delete(
    '/projects/:projectId/requirements/:reqId',
    { preHandler: requireProjectRole('EDITOR') },
    async (request) => {
      const { projectId, reqId } = request.params as { projectId: string; reqId: string };
      const existing = await findRequirement(app.prisma, projectId, reqId);
      if (!existing) throw notFound('Requirement');
      await softDeleteRequirement(app.prisma, projectId, existing.id, request.authUser.id);
      return { ok: true };
    },
  );

  // ----- versions & diff -----

  app.get(
    '/projects/:projectId/requirements/:reqId/versions',
    { preHandler: requireProjectRole('VIEWER') },
    async (request) => {
      const { projectId, reqId } = request.params as { projectId: string; reqId: string };
      const requirement = await findRequirement(app.prisma, projectId, reqId);
      if (!requirement) throw notFound('Requirement');
      const versions = await app.prisma.requirementVersion.findMany({
        where: { requirementId: requirement.id },
        orderBy: { version: 'desc' },
        include: { changedBy: { select: { id: true, displayName: true } } },
      });
      return { items: versions.map(toVersionDto) };
    },
  );

  app.get(
    '/projects/:projectId/requirements/:reqId/versions/:version',
    { preHandler: requireProjectRole('VIEWER') },
    async (request) => {
      const { projectId, reqId, version } = request.params as {
        projectId: string;
        reqId: string;
        version: string;
      };
      const requirement = await findRequirement(app.prisma, projectId, reqId);
      if (!requirement) throw notFound('Requirement');
      const v = await app.prisma.requirementVersion.findUnique({
        where: {
          requirementId_version: {
            requirementId: requirement.id,
            version: parseInt(version, 10),
          },
        },
        include: { changedBy: { select: { id: true, displayName: true } } },
      });
      if (!v) throw notFound('Version');
      return { version: toVersionDto(v) };
    },
  );

  app.get(
    '/projects/:projectId/requirements/:reqId/diff',
    { preHandler: requireProjectRole('VIEWER') },
    async (request) => {
      const { projectId, reqId } = request.params as { projectId: string; reqId: string };
      const { from, to } = request.query as { from?: string; to?: string };
      if (!from || !to) throw badRequest('Query params "from" and "to" are required');

      const requirement = await findRequirement(app.prisma, projectId, reqId);
      if (!requirement) throw notFound('Requirement');

      const [a, b] = await Promise.all([
        app.prisma.requirementVersion.findUnique({
          where: {
            requirementId_version: {
              requirementId: requirement.id,
              version: parseInt(from, 10),
            },
          },
        }),
        app.prisma.requirementVersion.findUnique({
          where: {
            requirementId_version: {
              requirementId: requirement.id,
              version: parseInt(to, 10),
            },
          },
        }),
      ]);
      if (!a || !b) throw notFound('Version');

      return {
        diff: {
          requirementId: requirement.id,
          fromVersion: a.version,
          toVersion: b.version,
          changes: diffSnapshots(
            { ...a, attributes: a.attributes as Record<string, unknown> },
            { ...b, attributes: b.attributes as Record<string, unknown> },
          ),
        },
      };
    },
  );

  // ----- per-requirement links -----

  app.get(
    '/projects/:projectId/requirements/:reqId/links',
    { preHandler: requireProjectRole('VIEWER') },
    async (request) => {
      const { projectId, reqId } = request.params as { projectId: string; reqId: string };
      const requirement = await findRequirement(app.prisma, projectId, reqId);
      if (!requirement) throw notFound('Requirement');

      const sel = { select: { id: true, key: true, title: true, status: true } };
      const links = await app.prisma.link.findMany({
        where: { OR: [{ sourceId: requirement.id }, { targetId: requirement.id }] },
        include: { source: sel, target: sel },
        orderBy: { createdAt: 'asc' },
      });
      return {
        items: links.map((l) => ({
          id: l.id,
          type: l.type,
          source: l.source,
          target: l.target,
          createdAt: l.createdAt.toISOString(),
        })),
      };
    },
  );
}
