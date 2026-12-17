import type { ConsentAction, Prisma } from '@prisma/client';
import { prisma } from '../config/prisma';

export interface AuditLogInput {
  userId?: string | null;
  entityType: string;
  entityId?: string | null;
  action: string;
  metadata?: Prisma.InputJsonValue;
  ipAddress?: string | null;
  userAgent?: string | null;
}

export interface ConsentLogInput {
  userId: string;
  loanId: string;
  action: ConsentAction;
  fieldsCovered: string[];
  ipAddress?: string | null;
  userAgent?: string | null;
}

export const auditRepository = {
  async log(input: AuditLogInput, tx?: Prisma.TransactionClient) {
    const client = tx ?? prisma;
    return client.auditLog.create({
      data: {
        userId: input.userId ?? null,
        entityType: input.entityType,
        entityId: input.entityId ?? null,
        action: input.action,
        metadata: input.metadata ?? undefined,
        ipAddress: input.ipAddress ?? null,
        userAgent: input.userAgent ?? null,
      },
    });
  },

  async logConsent(input: ConsentLogInput, tx?: Prisma.TransactionClient) {
    const client = tx ?? prisma;
    return client.consentLog.create({
      data: {
        userId: input.userId,
        loanId: input.loanId,
        action: input.action,
        fieldsCovered: input.fieldsCovered,
        ipAddress: input.ipAddress ?? null,
        userAgent: input.userAgent ?? null,
      },
    });
  },
};
