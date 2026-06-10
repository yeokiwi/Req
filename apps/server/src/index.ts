import { env } from './env.js';
import { buildApp } from './app.js';

const app = await buildApp({
  databaseUrl: env.databaseUrl,
  jwtSecret: env.jwtSecret,
  allowRegistration: env.allowRegistration,
  logger: true,
});

try {
  await app.listen({ port: env.port, host: env.host });
} catch (err) {
  app.log.error(err);
  process.exit(1);
}
