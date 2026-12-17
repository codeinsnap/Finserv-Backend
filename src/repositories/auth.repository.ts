import type { Prisma } from '@prisma/client';
import { prisma } from '../config/prisma';
import { DEFAULT_DASHBOARD_GOALS } from '../constants/taxonomies';

export const authRepository = {
  async findUserByEmail(email: string) {
    return prisma.user.findUnique({
      where: { email: email.toLowerCase() },
    });
  },

  async findUserById(id: string) {
    return prisma.user.findUnique({
      where: { id },
    });
  },

  async createUserWithDefaults(data: {
    name: string;
    email: string;
    passwordHash: string;
    initials: string;
    location: string;
    joined: string;
    accountCreatedAt?: Date;
  }) {
    return prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          name: data.name,
          email: data.email.toLowerCase(),
          passwordHash: data.passwordHash,
          initials: data.initials,
          location: data.location,
          joined: data.joined,
          accountCreatedAt: data.accountCreatedAt ?? new Date(),
        },
      });

      await tx.dashboardGoal.createMany({
        data: DEFAULT_DASHBOARD_GOALS.map((goal) => ({
          userId: user.id,
          kind: goal.kind,
          name: goal.name,
          targetAmount: goal.targetAmount,
          isLimit: goal.isLimit,
        })),
      });

      return user;
    });
  },

  async updateUserProfile(
    userId: string,
    data: {
      name: string;
      email: string;
      location: string;
      initials: string;
      avatarUrl?: string | null;
    },
  ) {
    return prisma.user.update({
      where: { id: userId },
      data: {
        name: data.name,
        email: data.email.toLowerCase(),
        location: data.location,
        initials: data.initials,
        ...(data.avatarUrl !== undefined ? { avatarUrl: data.avatarUrl } : {}),
      },
    });
  },

  async createRefreshToken(
    data: {
      id?: string;
      userId: string;
      tokenHash: string;
      familyId: string;
      expiresAt: Date;
      userAgent?: string | null;
      ipAddress?: string | null;
    },
    tx?: Prisma.TransactionClient,
  ) {
    const client = tx ?? prisma;
    return client.refreshToken.create({
      data: {
        ...(data.id ? { id: data.id } : {}),
        userId: data.userId,
        tokenHash: data.tokenHash,
        familyId: data.familyId,
        expiresAt: data.expiresAt,
        userAgent: data.userAgent ?? null,
        ipAddress: data.ipAddress ?? null,
      },
    });
  },

  async findRefreshTokenByHash(tokenHash: string) {
    return prisma.refreshToken.findUnique({
      where: { tokenHash },
      include: { user: true },
    });
  },

  async rotateRefreshToken(
    oldTokenId: string,
    newToken: {
      id: string;
      userId: string;
      tokenHash: string;
      familyId: string;
      expiresAt: Date;
      userAgent?: string | null;
      ipAddress?: string | null;
    },
  ) {
    return prisma.$transaction(async (tx) => {
      const created = await tx.refreshToken.create({
        data: {
          id: newToken.id,
          userId: newToken.userId,
          tokenHash: newToken.tokenHash,
          familyId: newToken.familyId,
          expiresAt: newToken.expiresAt,
          userAgent: newToken.userAgent ?? null,
          ipAddress: newToken.ipAddress ?? null,
        },
      });

      await tx.refreshToken.update({
        where: { id: oldTokenId },
        data: {
          revokedAt: new Date(),
          replacedByTokenId: created.id,
        },
      });

      return created;
    });
  },

  async revokeRefreshTokenByHash(tokenHash: string) {
    return prisma.refreshToken.updateMany({
      where: { tokenHash, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  },

  async revokeRefreshTokenFamily(familyId: string) {
    return prisma.refreshToken.updateMany({
      where: { familyId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  },

  async revokeAllUserRefreshTokens(userId: string) {
    return prisma.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  },
};
