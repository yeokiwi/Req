import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

// Load the repo-root .env so server can run from any cwd.
const here = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(here, '../../../.env') });
dotenv.config(); // also honor a local .env / pre-set environment

export const env = {
  databaseUrl: process.env.DATABASE_URL ?? 'postgresql://req:req@localhost:5432/req',
  jwtSecret: process.env.JWT_SECRET ?? 'insecure-dev-secret',
  port: parseInt(process.env.PORT ?? '3000', 10),
  host: process.env.HOST ?? '0.0.0.0',
  allowRegistration: (process.env.ALLOW_REGISTRATION ?? 'true') !== 'false',
  isProd: process.env.NODE_ENV === 'production',
};
