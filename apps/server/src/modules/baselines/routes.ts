import { createBaselineSchema } from '@req/shared';
import type { BaselineCompareEntry } from '@req/shared';
import type { FastifyInstance } from 'fastify';
import { audit } from '../../lib/audit.js';
import { diffSnapshots } from '../../lib/diff.js';
import { requireProjectRole } from '../../lib/rbac.js';
import { badRequest, conflict, notFound } from '../../plugins/errors.js';

export async function baselineRoutes(app: FastifyInstance) {
  app.addHook('onRequest', app.authenticate);

  app.get(
    '/projects/:projectId/baselines',
    { preHandler: requireProjectRole('VIEWER') },
    async (request) => {
      const { projectId } = request.params as { projectId: string };
      const baselines = await app.prisma.baseline.findMany({
        where: { projectId },
        include: {
          createdBy: { select: { id: true, displayName: true } },
          _count: { select: { items: true } },
        },
        orderBy: { createdAt: 'desc' },
      });
      return {
        items: baselines.map((b) => ({
          id: b.id,
          projectId: b.projectId,
          name: b.name,
          description: b.description,
          createdAt: b.createdAt.toISOString(),
          createdBy: b.createdBy,
          itemCount: b._count.items,
        })),
      };
    },
  );

  app.post(
    '/projects/:projectId/baselines',
    { preHandler: requireProjectRole('EDITOR') },
    async (request, reply) => {
      const { projectId } = request.params as { projectId: string };
      const body = createBaselineSchema.parse(request.body);

      const existing = await app.prisma.baseline.findUnique({
        where: { projectId_name: { projectId, name: body.name } },
      });
      if (existing) throw conflict(`Baseline "${body.name}" already exists`);

      const requirements = await app.prisma.requirement.findMany({
        where: {
          projectId,
          deletedAt: null,
          ...(body.requirementIds
            ? { id: { in: body.requirementIds } }
            : { status: { not: 'OBSOLETE' } }),
        },
        select: { id: true, currentVersion: true },
      });
      if (requirements.length === 0) {
        throw badRequest('No requirements to include in the baseline');
      }

      // Pin each requirement's current version snapshot.
      const versions = await app.prisma.requirementVersion.findMany({
        where: {
          OR: requirements.map((r) => ({ requirementId: r.id, version: r.currentVersion })),
        },
        select: { id: true, requirementId: true },
      });
      const versionByReq = new Map(versions.map((v) => [v.requirementId, v.id]));

      const baseline = await app.prisma.$transaction(async (tx) => {
        const b = await tx.baseline.create({
          data: {
            projectId,
            name: body.name,
            description: body.description,
            createdById: request.authUser.id,
          },
        });
        await tx.baselineItem.createMany({
          data: requirements.map((r) => ({
            baselineId: b.id,
            requirementId: r.id,
            requirementVersionId: versionByReq.get(r.id)!,
          })),
        });
        await audit(tx, {
          userId: request.authUser.id,
          projectId,
          action: 'baseline.create',
          entityId: b.id,
          meta: { name: b.name, items: requirements.length },
        });
        return b;
      });

      return reply.status(201).send({
        baseline: {
          id: baseline.id,
          projectId,
          name: baseline.name,
          description: baseline.description,
          createdAt: baseline.createdAt.toISOString(),
          itemCount: requirements.length,
        },
      });
    },
  );

  app.get(
    '/projects/:projectId/baselines/:baselineId',
    { preHandler: requireProjectRole('VIEWER') },
    async (request) => {
      const { projectId, baselineId } = request.params as {
        projectId: string;
        baselineId: string;
      };
      const baseline = await app.prisma.baseline.findFirst({
        where: { id: baselineId, projectId },
        include: {
          createdBy: { select: { id: true, displayName: true } },
          items: {
            include: {
              requirement: { select: { key: true, keyNumber: true } },
              requirementVersion: true,
            },
          },
        },
      });
      if (!baseline) throw notFound('Baseline');

      const items = baseline.items
        .map((item) => ({
          requirementId: item.requirementId,
          key: item.requirement.key,
          keyNumber: item.requirement.keyNumber,
          version: item.requirementVersion.version,
          title: item.requirementVersion.title,
          description: item.requirementVersion.description,
          status: item.requirementVersion.status,
          attributes: item.requirementVersion.attributes as Record<string, unknown>,
        }))
        .sort((a, b) => a.keyNumber - b.keyNumber);

      return {
        baseline: {
          id: baseline.id,
          projectId,
          name: baseline.name,
          description: baseline.description,
          createdAt: baseline.createdAt.toISOString(),
          createdBy: baseline.createdBy,
          itemCount: items.length,
        },
        items,
      };
    },
  );

  app.delete(
    '/projects/:projectId/baselines/:baselineId',
    { preHandler: requireProjectRole('EDITOR') },
    async (request) => {
      const { projectId, baselineId } = request.params as {
        projectId: string;
        baselineId: string;
      };
      const baseline = await app.prisma.baseline.findFirst({
        where: { id: baselineId, projectId },
      });
      if (!baseline) throw notFound('Baseline');
      await app.prisma.baseline.delete({ where: { id: baselineId } });
      await audit(app.prisma, {
        userId: request.authUser.id,
        projectId,
        action: 'baseline.delete',
        entityId: baselineId,
        meta: { name: baseline.name },
      });
      return { ok: true };
    },
  );

  /**
   * Compare baseline :baselineId (the "from" side) against another baseline
   * or the literal "current" (live state of the project).
   */
  app.get(
    '/projects/:projectId/baselines/:baselineId/compare/:otherId',
    { preHandler: requireProjectRole('VIEWER') },
    async (request) => {
      const { projectId, baselineId, otherId } = request.params as {
        projectId: string;
        baselineId: string;
        otherId: string;
      };

      const from = await loadSide(app, projectId, baselineId);
      const to =
        otherId === 'current'
          ? await loadCurrentSide(app, projectId)
          : await loadSide(app, projectId, otherId);

      const added: BaselineCompareEntry[] = [];
      const removed: BaselineCompareEntry[] = [];
      const changed: BaselineCompareEntry[] = [];
      let unchangedCount = 0;

      for (const [reqId, entry] of to.entries()) {
        const before = from.get(reqId);
        if (!before) {
          added.push({ requirementId: reqId, key: entry.key, title: entry.title, toVersion: entry.version });
        } else if (before.versionId !== entry.versionId) {
          changed.push({
            requirementId: reqId,
            key: entry.key,
            title: entry.title,
            fromVersion: before.version,
            toVersion: entry.version,
          });
        } else {
          unchangedCount += 1;
        }
      }
      for (const [reqId, entry] of from.entries()) {
        if (!to.has(reqId)) {
          removed.push({
            requirementId: reqId,
            key: entry.key,
            title: entry.title,
            fromVersion: entry.version,
          });
        }
      }

      const sortByKey = (a: BaselineCompareEntry, b: BaselineCompareEntry) =>
        a.key.localeCompare(b.key, undefined, { numeric: true });
      return {
        compare: {
          added: added.sort(sortByKey),
          removed: removed.sort(sortByKey),
          changed: changed.sort(sortByKey),
          unchangedCount,
        },
      };
    },
  );

  /** Field-level diff of one requirement between two baselines (or current). */
  app.get(
    '/projects/:projectId/baselines/:baselineId/compare/:otherId/requirements/:reqId',
    { preHandler: requireProjectRole('VIEWER') },
    async (request) => {
      const { projectId, baselineId, otherId, reqId } = request.params as Record<string, string>;

      const fromItem = await app.prisma.baselineItem.findFirst({
        where: { baselineId, requirementId: reqId, baseline: { projectId } },
        include: { requirementVersion: true },
      });
      if (!fromItem) throw notFound('Baseline item');

      let toSnapshot: {
        version: number;
        title: string;
        description: string;
        status: string;
        attributes: unknown;
      } | null = null;
      if (otherId === 'current') {
        const req = await app.prisma.requirement.findFirst({
          where: { id: reqId!, projectId, deletedAt: null },
        });
        if (req) {
          toSnapshot = {
            version: req.currentVersion,
            title: req.title,
            description: req.description,
            status: req.status,
            attributes: req.attributes,
          };
        }
      } else {
        const item = await app.prisma.baselineItem.findFirst({
          where: { baselineId: otherId, requirementId: reqId, baseline: { projectId } },
          include: { requirementVersion: true },
        });
        if (item) toSnapshot = item.requirementVersion;
      }
      if (!toSnapshot) throw notFound('Comparison target');

      const a = fromItem.requirementVersion;
      return {
        diff: {
          requirementId: reqId,
          fromVersion: a.version,
          toVersion: toSnapshot.version,
          changes: diffSnapshots(
            { ...a, attributes: a.attributes as Record<string, unknown> },
            {
              title: toSnapshot.title,
              description: toSnapshot.description,
              status: toSnapshot.status,
              attributes: toSnapshot.attributes as Record<string, unknown>,
            },
          ),
        },
      };
    },
  );
}

type Side = Map<string, { key: string; title: string; version: number; versionId: string }>;

async function loadSide(
  app: FastifyInstance,
  projectId: string,
  baselineId: string,
): Promise<Side> {
  const baseline = await app.prisma.baseline.findFirst({
    where: { id: baselineId, projectId },
    include: {
      items: {
        include: {
          requirement: { select: { key: true } },
          requirementVersion: { select: { id: true, version: true, title: true } },
        },
      },
    },
  });
  if (!baseline) throw notFound('Baseline');
  return new Map(
    baseline.items.map((item) => [
      item.requirementId,
      {
        key: item.requirement.key,
        title: item.requirementVersion.title,
        version: item.requirementVersion.version,
        versionId: item.requirementVersionId,
      },
    ]),
  );
}

async function loadCurrentSide(app: FastifyInstance, projectId: string): Promise<Side> {
  const requirements = await app.prisma.requirement.findMany({
    where: { projectId, deletedAt: null, status: { not: 'OBSOLETE' } },
    select: { id: true, key: true, title: true, currentVersion: true },
  });
  const versions = await app.prisma.requirementVersion.findMany({
    where: { OR: requirements.map((r) => ({ requirementId: r.id, version: r.currentVersion })) },
    select: { id: true, requirementId: true },
  });
  const versionByReq = new Map(versions.map((v) => [v.requirementId, v.id]));
  return new Map(
    requirements.map((r) => [
      r.id,
      {
        key: r.key,
        title: r.title,
        version: r.currentVersion,
        versionId: versionByReq.get(r.id) ?? '',
      },
    ]),
  );
}
