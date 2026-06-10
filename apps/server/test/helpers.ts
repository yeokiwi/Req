import type { FastifyInstance } from 'fastify';
import argon2 from 'argon2';
import '../src/env.js';
import { buildApp } from '../src/app.js';
import { signAccessToken } from '../src/plugins/auth.js';

export const TEST_DB_URL =
  process.env.TEST_DATABASE_URL ?? 'postgresql://req:req@localhost:5433/req_test';

export async function makeApp(): Promise<FastifyInstance> {
  const app = await buildApp({
    databaseUrl: TEST_DB_URL,
    jwtSecret: 'test-secret',
    allowRegistration: true,
  });
  await app.ready();
  return app;
}

export async function truncateAll(app: FastifyInstance) {
  await app.prisma.$executeRawUnsafe(`
    TRUNCATE TABLE audit_log, baseline_items, baselines, links,
      requirement_versions, requirements, attribute_definitions,
      project_members, projects, users RESTART IDENTITY CASCADE
  `);
}

let userSeq = 0;

export async function createUser(
  app: FastifyInstance,
  opts: { isAdmin?: boolean } = {},
): Promise<{ id: string; email: string; token: string }> {
  userSeq += 1;
  const user = await app.prisma.user.create({
    data: {
      email: `user${userSeq}@test.dev`,
      displayName: `User ${userSeq}`,
      passwordHash: await argon2.hash('password123'),
      isAdmin: opts.isAdmin ?? false,
    },
  });
  return { id: user.id, email: user.email, token: signAccessToken(app, user) };
}

export async function createProject(
  app: FastifyInstance,
  ownerUserId: string,
  opts: { prefix?: string } = {},
): Promise<{ id: string; prefix: string }> {
  const prefix = opts.prefix ?? `P${userSeq}${Math.floor(Math.random() * 1000)}`;
  const project = await app.prisma.project.create({
    data: {
      name: `Project ${prefix}`,
      prefix,
      members: { create: { userId: ownerUserId, role: 'ADMIN' } },
    },
  });
  return { id: project.id, prefix: project.prefix };
}

export async function addMember(
  app: FastifyInstance,
  projectId: string,
  userId: string,
  role: 'VIEWER' | 'EDITOR' | 'ADMIN',
) {
  await app.prisma.projectMember.create({ data: { projectId, userId, role } });
}

export function auth(token: string) {
  return { authorization: `Bearer ${token}` };
}
