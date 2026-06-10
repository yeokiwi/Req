import { registerSchema, updateUserSchema } from '@req/shared';
import argon2 from 'argon2';
import type { FastifyInstance } from 'fastify';
import { audit } from '../../lib/audit.js';
import { badRequest, conflict, forbidden, notFound } from '../../plugins/errors.js';
import { toUserDto } from '../auth/routes.js';

export async function userRoutes(app: FastifyInstance) {
  app.addHook('onRequest', app.authenticate);

  // Any authenticated user may list users (needed to add project members).
  app.get('/users', async () => {
    const users = await app.prisma.user.findMany({ orderBy: { displayName: 'asc' } });
    return { items: users.map(toUserDto) };
  });

  app.post('/users', async (request, reply) => {
    if (!request.authUser.isAdmin) throw forbidden('Admin only');
    const body = registerSchema.parse(request.body);
    const existing = await app.prisma.user.findUnique({ where: { email: body.email } });
    if (existing) throw conflict('Email already registered');
    const user = await app.prisma.user.create({
      data: {
        email: body.email,
        displayName: body.displayName,
        passwordHash: await argon2.hash(body.password),
      },
    });
    await audit(app.prisma, {
      userId: request.authUser.id,
      action: 'user.create',
      entityId: user.id,
    });
    return reply.status(201).send({ user: toUserDto(user) });
  });

  app.patch('/users/:userId', async (request) => {
    const { userId } = request.params as { userId: string };
    const isSelf = userId === request.authUser.id;
    if (!request.authUser.isAdmin && !isSelf) throw forbidden('Admin only');

    const body = updateUserSchema.parse(request.body);
    if (body.isAdmin !== undefined && !request.authUser.isAdmin) {
      throw forbidden('Only admins can change admin status');
    }
    if (body.isAdmin === false && isSelf) {
      throw badRequest('You cannot remove your own admin status');
    }
    const existing = await app.prisma.user.findUnique({ where: { id: userId } });
    if (!existing) throw notFound('User');

    const user = await app.prisma.user.update({
      where: { id: userId },
      data: {
        displayName: body.displayName,
        isAdmin: body.isAdmin,
        ...(body.password ? { passwordHash: await argon2.hash(body.password) } : {}),
      },
    });
    await audit(app.prisma, {
      userId: request.authUser.id,
      action: 'user.update',
      entityId: userId,
    });
    return { user: toUserDto(user) };
  });

  app.delete('/users/:userId', async (request) => {
    if (!request.authUser.isAdmin) throw forbidden('Admin only');
    const { userId } = request.params as { userId: string };
    if (userId === request.authUser.id) throw badRequest('You cannot delete yourself');
    const existing = await app.prisma.user.findUnique({ where: { id: userId } });
    if (!existing) throw notFound('User');
    await app.prisma.user.delete({ where: { id: userId } });
    await audit(app.prisma, {
      userId: request.authUser.id,
      action: 'user.delete',
      entityId: userId,
    });
    return { ok: true };
  });
}
