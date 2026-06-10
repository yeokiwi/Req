import fastifyCors from '@fastify/cors';
import fastifyMultipart from '@fastify/multipart';
import Fastify from 'fastify';
import { registerAuth } from './plugins/auth.js';
import { registerErrorHandler } from './plugins/errors.js';
import { registerPrisma } from './plugins/prisma.js';
import { attributeRoutes } from './modules/attributes/routes.js';
import { authRoutes } from './modules/auth/routes.js';
import { baselineRoutes } from './modules/baselines/routes.js';
import { importExportRoutes } from './modules/import-export/routes.js';
import { linkRoutes } from './modules/links/routes.js';
import { projectRoutes } from './modules/projects/routes.js';
import { requirementRoutes } from './modules/requirements/routes.js';
import { userRoutes } from './modules/users/routes.js';

export interface BuildAppOptions {
  databaseUrl: string;
  jwtSecret: string;
  allowRegistration?: boolean;
  logger?: boolean;
}

export async function buildApp(options: BuildAppOptions) {
  const app = Fastify({
    logger: options.logger ?? false,
    bodyLimit: 10 * 1024 * 1024,
  });

  registerErrorHandler(app);
  registerPrisma(app, options.databaseUrl);
  await registerAuth(app, options.jwtSecret);
  await app.register(fastifyCors, { origin: true, credentials: true });
  await app.register(fastifyMultipart, { limits: { fileSize: 20 * 1024 * 1024 } });

  app.get('/healthz', async () => ({ ok: true }));

  await app.register(
    async (api) => {
      await api.register(authRoutes(options.allowRegistration ?? true));
      await api.register(userRoutes);
      await api.register(projectRoutes);
      await api.register(attributeRoutes);
      await api.register(requirementRoutes);
      await api.register(linkRoutes);
      await api.register(baselineRoutes);
      await api.register(importExportRoutes);
    },
    { prefix: '/api/v1' },
  );

  return app;
}
