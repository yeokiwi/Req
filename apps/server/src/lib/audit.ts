import type { Prisma, PrismaClient } from '@prisma/client';

type Db = PrismaClient | Prisma.TransactionClient;

export async function audit(
  db: Db,
  entry: {
    userId: string;
    projectId?: string;
    action: string;
    entityId?: string;
    meta?: Prisma.InputJsonValue;
  },
) {
  await db.auditLog.create({ data: entry });
}
