import fastifyCookie from '@fastify/cookie';
import fastifyJwt from '@fastify/jwt';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';

export interface AuthUser {
  id: string;
  isAdmin: boolean;
}

declare module 'fastify' {
  interface FastifyInstance {
    authenticate: (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
  }
  interface FastifyRequest {
    authUser: AuthUser;
  }
}

declare module '@fastify/jwt' {
  interface FastifyJWT {
    payload: { sub: string; isAdmin: boolean; typ: 'access' | 'refresh' };
    user: { sub: string; isAdmin: boolean; typ: 'access' | 'refresh' };
  }
}

export const REFRESH_COOKIE = 'req_refresh';

export async function registerAuth(app: FastifyInstance, jwtSecret: string) {
  await app.register(fastifyCookie);
  await app.register(fastifyJwt, { secret: jwtSecret });

  app.decorateRequest('authUser');

  app.decorate('authenticate', async (request: FastifyRequest) => {
    await request.jwtVerify();
    if (request.user.typ !== 'access') {
      throw Object.assign(new Error('Invalid token type'), { statusCode: 401 });
    }
    request.authUser = { id: request.user.sub, isAdmin: request.user.isAdmin };
  });
}

export function signAccessToken(app: FastifyInstance, user: { id: string; isAdmin: boolean }) {
  return app.jwt.sign({ sub: user.id, isAdmin: user.isAdmin, typ: 'access' }, { expiresIn: '15m' });
}

export function signRefreshToken(app: FastifyInstance, user: { id: string; isAdmin: boolean }) {
  return app.jwt.sign({ sub: user.id, isAdmin: user.isAdmin, typ: 'refresh' }, { expiresIn: '7d' });
}
