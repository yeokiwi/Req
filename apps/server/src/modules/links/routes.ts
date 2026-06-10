import { LINK_TYPES, createLinkSchema } from '@req/shared';
import type { LinkType, MatrixCell } from '@req/shared';
import type { FastifyInstance } from 'fastify';
import { audit } from '../../lib/audit.js';
import { requireProjectRole } from '../../lib/rbac.js';
import { badRequest, conflict, notFound } from '../../plugins/errors.js';

export async function linkRoutes(app: FastifyInstance) {
  app.addHook('onRequest', app.authenticate);

  app.post(
    '/projects/:projectId/links',
    { preHandler: requireProjectRole('EDITOR') },
    async (request, reply) => {
      const { projectId } = request.params as { projectId: string };
      const body = createLinkSchema.parse(request.body);
      if (body.sourceId === body.targetId) {
        throw badRequest('A requirement cannot link to itself');
      }

      const [source, target] = await Promise.all([
        app.prisma.requirement.findFirst({
          where: { id: body.sourceId, projectId, deletedAt: null },
        }),
        app.prisma.requirement.findFirst({
          where: { id: body.targetId, projectId, deletedAt: null },
        }),
      ]);
      if (!source || !target) throw notFound('Requirement');

      const existing = await app.prisma.link.findUnique({
        where: {
          sourceId_targetId_type: {
            sourceId: body.sourceId,
            targetId: body.targetId,
            type: body.type,
          },
        },
      });
      if (existing) throw conflict('This link already exists');

      const sel = { select: { id: true, key: true, title: true, status: true } };
      const link = await app.prisma.link.create({
        data: { projectId, ...body, createdById: request.authUser.id },
        include: { source: sel, target: sel },
      });
      await audit(app.prisma, {
        userId: request.authUser.id,
        projectId,
        action: 'link.create',
        entityId: link.id,
        meta: { source: source.key, target: target.key, type: body.type },
      });
      return reply.status(201).send({
        link: {
          id: link.id,
          type: link.type,
          source: link.source,
          target: link.target,
          createdAt: link.createdAt.toISOString(),
        },
      });
    },
  );

  app.delete(
    '/projects/:projectId/links/:linkId',
    { preHandler: requireProjectRole('EDITOR') },
    async (request) => {
      const { projectId, linkId } = request.params as { projectId: string; linkId: string };
      const link = await app.prisma.link.findFirst({ where: { id: linkId, projectId } });
      if (!link) throw notFound('Link');
      await app.prisma.link.delete({ where: { id: linkId } });
      await audit(app.prisma, {
        userId: request.authUser.id,
        projectId,
        action: 'link.delete',
        entityId: linkId,
      });
      return { ok: true };
    },
  );

  /**
   * Traceability matrix: rows are link sources, columns are link targets.
   * A row is "covered" when it has at least one outgoing link of the
   * selected type. Coverage % = covered rows / total rows.
   */
  app.get(
    '/projects/:projectId/traceability-matrix',
    { preHandler: requireProjectRole('VIEWER') },
    async (request) => {
      const { projectId } = request.params as { projectId: string };
      const { linkType } = request.query as { linkType?: string };
      if (linkType && !LINK_TYPES.includes(linkType as LinkType)) {
        throw badRequest(`linkType must be one of: ${LINK_TYPES.join(', ')}`);
      }

      const requirements = await app.prisma.requirement.findMany({
        where: { projectId, deletedAt: null, status: { not: 'OBSOLETE' } },
        orderBy: { keyNumber: 'asc' },
        select: { id: true, key: true, title: true, status: true },
      });
      const links = await app.prisma.link.findMany({
        where: { projectId, ...(linkType ? { type: linkType as LinkType } : {}) },
        select: { id: true, sourceId: true, targetId: true, type: true },
      });

      const activeIds = new Set(requirements.map((r) => r.id));
      const cells: Record<string, Record<string, MatrixCell[]>> = {};
      const coveredRows = new Set<string>();
      for (const link of links) {
        if (!activeIds.has(link.sourceId) || !activeIds.has(link.targetId)) continue;
        ((cells[link.sourceId] ??= {})[link.targetId] ??= []).push({
          linkId: link.id,
          type: link.type,
        });
        coveredRows.add(link.sourceId);
      }

      const rows = requirements.map((r) => ({ ...r, covered: coveredRows.has(r.id) }));
      return {
        matrix: {
          rows,
          columns: requirements,
          cells,
          coveragePercent:
            requirements.length === 0
              ? 0
              : Math.round((coveredRows.size / requirements.length) * 1000) / 10,
        },
      };
    },
  );
}
