import { loginSchema, registerSchema } from '@req/shared';
import argon2 from 'argon2';
import type { FastifyInstance } from 'fastify';
import { audit } from '../../lib/audit.js';
import { AppError, conflict, forbidden } from '../../plugins/errors.js';
import { REFRESH_COOKIE, signAccessToken, signRefreshToken } from '../../plugins/auth.js';

function toUserDto(u: {
  id: string;
  email: string;
  displayName: string;
  isAdmin: boolean;
  createdAt: Date;
}) {
  return {
    id: u.id,
    email: u.email,
    displayName: u.displayName,
    isAdmin: u.isAdmin,
    createdAt: u.createdAt.toISOString(),
  };
}

export function authRoutes(allowRegistration: boolean) {
  return async function (app: FastifyInstance) {
    function setRefreshCookie(reply: import('fastify').FastifyReply, token: string) {
      reply.setCookie(REFRESH_COOKIE, token, {
        httpOnly: true,
        sameSite: 'lax',
        path: '/api/v1/auth',
        maxAge: 7 * 24 * 3600,
      });
    }

    app.post('/auth/register', async (request, reply) => {
      if (!allowRegistration) throw forbidden('Self-registration is disabled');
      const body = registerSchema.parse(request.body);
      const existing = await app.prisma.user.findUnique({ where: { email: body.email } });
      if (existing) throw conflict('Email already registered');

      // First user becomes global admin so a fresh install is usable.
      const userCount = await app.prisma.user.count();
      const user = await app.prisma.user.create({
        data: {
          email: body.email,
          displayName: body.displayName,
          passwordHash: await argon2.hash(body.password),
          isAdmin: userCount === 0,
        },
      });
      await audit(app.prisma, { userId: user.id, action: 'user.register', entityId: user.id });

      setRefreshCookie(reply, signRefreshToken(app, user));
      return reply
        .status(201)
        .send({ user: toUserDto(user), accessToken: signAccessToken(app, user) });
    });

    app.post('/auth/login', async (request, reply) => {
      const body = loginSchema.parse(request.body);
      const user = await app.prisma.user.findUnique({ where: { email: body.email } });
      if (!user || !(await argon2.verify(user.passwordHash, body.password))) {
        throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
      }
      await audit(app.prisma, { userId: user.id, action: 'user.login' });

      setRefreshCookie(reply, signRefreshToken(app, user));
      return { user: toUserDto(user), accessToken: signAccessToken(app, user) };
    });

    app.post('/auth/refresh', async (request, reply) => {
      const token = request.cookies[REFRESH_COOKIE];
      if (!token) throw new AppError(401, 'NO_REFRESH_TOKEN', 'Missing refresh token');
      let payload: { sub: string; typ: string };
      try {
        payload = app.jwt.verify(token);
      } catch {
        throw new AppError(401, 'INVALID_REFRESH_TOKEN', 'Invalid refresh token');
      }
      if (payload.typ !== 'refresh')
        throw new AppError(401, 'INVALID_REFRESH_TOKEN', 'Invalid refresh token');

      const user = await app.prisma.user.findUnique({ where: { id: payload.sub } });
      if (!user) throw new AppError(401, 'INVALID_REFRESH_TOKEN', 'User no longer exists');

      setRefreshCookie(reply, signRefreshToken(app, user));
      return { user: toUserDto(user), accessToken: signAccessToken(app, user) };
    });

    app.post('/auth/logout', async (_request, reply) => {
      reply.clearCookie(REFRESH_COOKIE, { path: '/api/v1/auth' });
      return { ok: true };
    });

    app.get('/auth/me', { onRequest: [app.authenticate] }, async (request) => {
      const user = await app.prisma.user.findUniqueOrThrow({
        where: { id: request.authUser.id },
      });
      return { user: toUserDto(user) };
    });
  };
}

export { toUserDto };
