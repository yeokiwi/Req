import { PrismaClient } from '@prisma/client';
import argon2 from 'argon2';
import '../src/env.js';

const prisma = new PrismaClient();

async function main() {
  const adminEmail = 'admin@example.com';
  const existing = await prisma.user.findUnique({ where: { email: adminEmail } });
  if (existing) {
    console.log('Seed already applied; skipping.');
    return;
  }

  const admin = await prisma.user.create({
    data: {
      email: adminEmail,
      displayName: 'Admin',
      passwordHash: await argon2.hash('admin1234'),
      isAdmin: true,
    },
  });

  const project = await prisma.project.create({
    data: {
      name: 'Demo Project',
      prefix: 'DEMO',
      description: 'A sample project to explore the tool',
      reqCounter: 3,
      members: { create: { userId: admin.id, role: 'ADMIN' } },
      attributeDefs: {
        create: [
          {
            name: 'Priority',
            key: 'priority',
            type: 'SELECT',
            options: ['High', 'Medium', 'Low'],
            required: false,
            position: 0,
          },
          { name: 'Component', key: 'component', type: 'TEXT', position: 1 },
        ],
      },
    },
  });

  const samples = [
    {
      n: 1,
      title: 'The system shall allow users to log in with email and password',
      status: 'APPROVED' as const,
      attributes: { priority: 'High', component: 'Auth' },
    },
    {
      n: 2,
      title: 'The system shall encrypt all data in transit using TLS 1.2+',
      status: 'DRAFT' as const,
      attributes: { priority: 'High', component: 'Security' },
    },
    {
      n: 3,
      title: 'The system shall export requirements to Excel',
      status: 'DRAFT' as const,
      attributes: { priority: 'Medium' },
    },
  ];

  for (const s of samples) {
    await prisma.requirement.create({
      data: {
        projectId: project.id,
        keyNumber: s.n,
        key: `DEMO-${String(s.n).padStart(3, '0')}`,
        title: s.title,
        status: s.status,
        attributes: s.attributes,
        createdById: admin.id,
        versions: {
          create: {
            version: 1,
            title: s.title,
            description: '',
            status: s.status,
            attributes: s.attributes,
            changedById: admin.id,
            changeNote: 'Created',
          },
        },
      },
    });
  }

  console.log('Seeded admin user (admin@example.com / admin1234) and Demo Project.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
