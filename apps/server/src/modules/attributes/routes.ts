import { createAttributeSchema, updateAttributeSchema } from '@req/shared';
import type { FastifyInstance } from 'fastify';
import { audit } from '../../lib/audit.js';
import { requireProjectRole } from '../../lib/rbac.js';
import { badRequest, conflict, notFound } from '../../plugins/errors.js';

function toDto(d: {
  id: string;
  projectId: string;
  name: string;
  key: string;
  type: string;
  options: unknown;
  required: boolean;
  position: number;
}) {
  return { ...d, options: (d.options as string[] | null) ?? null };
}

export async function attributeRoutes(app: FastifyInstance) {
  app.addHook('onRequest', app.authenticate);

  app.get(
    '/projects/:projectId/attributes',
    { preHandler: requireProjectRole('VIEWER') },
    async (request) => {
      const { projectId } = request.params as { projectId: string };
      const defs = await app.prisma.attributeDefinition.findMany({
        where: { projectId },
        orderBy: { position: 'asc' },
      });
      return { items: defs.map(toDto) };
    },
  );

  app.post(
    '/projects/:projectId/attributes',
    { preHandler: requireProjectRole('ADMIN') },
    async (request, reply) => {
      const { projectId } = request.params as { projectId: string };
      const body = createAttributeSchema.parse(request.body);
      if ((body.type === 'SELECT' || body.type === 'MULTI_SELECT') && !body.options?.length) {
        throw badRequest('SELECT attributes require options');
      }
      const existing = await app.prisma.attributeDefinition.findUnique({
        where: { projectId_key: { projectId, key: body.key } },
      });
      if (existing) throw conflict(`Attribute key "${body.key}" already exists`);

      const def = await app.prisma.attributeDefinition.create({
        data: { projectId, ...body },
      });
      await audit(app.prisma, {
        userId: request.authUser.id,
        projectId,
        action: 'attribute.create',
        entityId: def.id,
        meta: { key: def.key },
      });
      return reply.status(201).send({ attribute: toDto(def) });
    },
  );

  app.patch(
    '/projects/:projectId/attributes/:attrId',
    { preHandler: requireProjectRole('ADMIN') },
    async (request) => {
      const { projectId, attrId } = request.params as { projectId: string; attrId: string };
      const body = updateAttributeSchema.parse(request.body);
      const existing = await app.prisma.attributeDefinition.findFirst({
        where: { id: attrId, projectId },
      });
      if (!existing) throw notFound('Attribute');
      const def = await app.prisma.attributeDefinition.update({
        where: { id: attrId },
        data: body,
      });
      await audit(app.prisma, {
        userId: request.authUser.id,
        projectId,
        action: 'attribute.update',
        entityId: attrId,
      });
      return { attribute: toDto(def) };
    },
  );

  app.delete(
    '/projects/:projectId/attributes/:attrId',
    { preHandler: requireProjectRole('ADMIN') },
    async (request) => {
      const { projectId, attrId } = request.params as { projectId: string; attrId: string };
      const existing = await app.prisma.attributeDefinition.findFirst({
        where: { id: attrId, projectId },
      });
      if (!existing) throw notFound('Attribute');
      await app.prisma.attributeDefinition.delete({ where: { id: attrId } });
      await audit(app.prisma, {
        userId: request.authUser.id,
        projectId,
        action: 'attribute.delete',
        entityId: attrId,
        meta: { key: existing.key },
      });
      return { ok: true };
    },
  );
}
