import type { ProjectRole } from '@req/shared';
import { roleAtLeast } from '@req/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { forbidden, notFound } from '../plugins/errors.js';

declare module 'fastify' {
  interface FastifyRequest {
    projectRole?: ProjectRole;
  }
}

/**
 * preHandler enforcing project membership with at least `minRole`.
 * Global admins bypass and act as project ADMINs.
 * Attaches request.projectRole for handlers that need it.
 */
export function requireProjectRole(minRole: ProjectRole) {
  return async function (this: unknown, request: FastifyRequest, _reply: FastifyReply) {
    const { projectId } = request.params as { projectId: string };
    const app = request.server;

    const project = await app.prisma.project.findUnique({
      where: { id: projectId },
      select: { id: true },
    });
    if (!project) throw notFound('Project');

    if (request.authUser.isAdmin) {
      request.projectRole = 'ADMIN';
      return;
    }

    const membership = await app.prisma.projectMember.findUnique({
      where: { projectId_userId: { projectId, userId: request.authUser.id } },
    });
    if (!membership) throw forbidden('You are not a member of this project');
    if (!roleAtLeast(membership.role, minRole)) {
      throw forbidden(`Requires ${minRole} role on this project`);
    }
    request.projectRole = membership.role;
  };
}
