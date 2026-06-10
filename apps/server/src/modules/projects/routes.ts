import { createProjectSchema, memberRoleSchema, updateProjectSchema } from '@req/shared';
import type { FastifyInstance } from 'fastify';
import { audit } from '../../lib/audit.js';
import { requireProjectRole } from '../../lib/rbac.js';
import { badRequest, conflict, notFound } from '../../plugins/errors.js';

export async function projectRoutes(app: FastifyInstance) {
  app.addHook('onRequest', app.authenticate);

  app.get('/projects', async (request) => {
    const where = request.authUser.isAdmin
      ? {}
      : { members: { some: { userId: request.authUser.id } } };
    const projects = await app.prisma.project.findMany({
      where,
      include: {
        members: { where: { userId: request.authUser.id }, select: { role: true } },
        _count: { select: { requirements: { where: { deletedAt: null } } } },
      },
      orderBy: { name: 'asc' },
    });
    return {
      items: projects.map((p) => ({
        id: p.id,
        name: p.name,
        prefix: p.prefix,
        description: p.description,
        createdAt: p.createdAt.toISOString(),
        myRole: p.members[0]?.role ?? (request.authUser.isAdmin ? 'ADMIN' : null),
        requirementCount: p._count.requirements,
      })),
    };
  });

  app.post('/projects', async (request, reply) => {
    const body = createProjectSchema.parse(request.body);
    const existing = await app.prisma.project.findUnique({ where: { prefix: body.prefix } });
    if (existing) throw conflict(`Prefix "${body.prefix}" is already in use`);

    const project = await app.prisma.project.create({
      data: {
        name: body.name,
        prefix: body.prefix,
        description: body.description,
        members: { create: { userId: request.authUser.id, role: 'ADMIN' } },
      },
    });
    await audit(app.prisma, {
      userId: request.authUser.id,
      projectId: project.id,
      action: 'project.create',
      entityId: project.id,
    });
    return reply.status(201).send({
      project: {
        id: project.id,
        name: project.name,
        prefix: project.prefix,
        description: project.description,
        createdAt: project.createdAt.toISOString(),
        myRole: 'ADMIN',
      },
    });
  });

  app.get(
    '/projects/:projectId',
    { preHandler: requireProjectRole('VIEWER') },
    async (request) => {
      const { projectId } = request.params as { projectId: string };
      const p = await app.prisma.project.findUniqueOrThrow({
        where: { id: projectId },
        include: { _count: { select: { requirements: { where: { deletedAt: null } } } } },
      });
      return {
        project: {
          id: p.id,
          name: p.name,
          prefix: p.prefix,
          description: p.description,
          createdAt: p.createdAt.toISOString(),
          myRole: request.projectRole,
          requirementCount: p._count.requirements,
        },
      };
    },
  );

  app.patch(
    '/projects/:projectId',
    { preHandler: requireProjectRole('ADMIN') },
    async (request) => {
      const { projectId } = request.params as { projectId: string };
      const body = updateProjectSchema.parse(request.body);
      const p = await app.prisma.project.update({ where: { id: projectId }, data: body });
      await audit(app.prisma, {
        userId: request.authUser.id,
        projectId,
        action: 'project.update',
        entityId: projectId,
      });
      return {
        project: {
          id: p.id,
          name: p.name,
          prefix: p.prefix,
          description: p.description,
          createdAt: p.createdAt.toISOString(),
          myRole: request.projectRole,
        },
      };
    },
  );

  app.delete(
    '/projects/:projectId',
    { preHandler: requireProjectRole('ADMIN') },
    async (request) => {
      const { projectId } = request.params as { projectId: string };
      await app.prisma.project.delete({ where: { id: projectId } });
      await audit(app.prisma, {
        userId: request.authUser.id,
        action: 'project.delete',
        entityId: projectId,
      });
      return { ok: true };
    },
  );

  // ----- members -----

  app.get(
    '/projects/:projectId/members',
    { preHandler: requireProjectRole('VIEWER') },
    async (request) => {
      const { projectId } = request.params as { projectId: string };
      const members = await app.prisma.projectMember.findMany({
        where: { projectId },
        include: { user: { select: { id: true, email: true, displayName: true } } },
        orderBy: { user: { displayName: 'asc' } },
      });
      return {
        items: members.map((m) => ({
          userId: m.userId,
          email: m.user.email,
          displayName: m.user.displayName,
          role: m.role,
        })),
      };
    },
  );

  app.put(
    '/projects/:projectId/members/:userId',
    { preHandler: requireProjectRole('ADMIN') },
    async (request) => {
      const { projectId, userId } = request.params as { projectId: string; userId: string };
      const { role } = memberRoleSchema.parse(request.body);

      const user = await app.prisma.user.findUnique({ where: { id: userId } });
      if (!user) throw notFound('User');

      await app.prisma.projectMember.upsert({
        where: { projectId_userId: { projectId, userId } },
        create: { projectId, userId, role },
        update: { role },
      });
      await audit(app.prisma, {
        userId: request.authUser.id,
        projectId,
        action: 'member.upsert',
        entityId: userId,
        meta: { role },
      });
      return { ok: true };
    },
  );

  app.delete(
    '/projects/:projectId/members/:userId',
    { preHandler: requireProjectRole('ADMIN') },
    async (request) => {
      const { projectId, userId } = request.params as { projectId: string; userId: string };

      const admins = await app.prisma.projectMember.count({
        where: { projectId, role: 'ADMIN' },
      });
      const target = await app.prisma.projectMember.findUnique({
        where: { projectId_userId: { projectId, userId } },
      });
      if (!target) throw notFound('Member');
      if (target.role === 'ADMIN' && admins <= 1) {
        throw badRequest('Cannot remove the last project admin');
      }

      await app.prisma.projectMember.delete({
        where: { projectId_userId: { projectId, userId } },
      });
      await audit(app.prisma, {
        userId: request.authUser.id,
        projectId,
        action: 'member.remove',
        entityId: userId,
      });
      return { ok: true };
    },
  );
}
