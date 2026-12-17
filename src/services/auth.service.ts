import crypto from 'node:crypto';
import type { User } from '@prisma/client';
import { env } from '../config/env';
import { ConflictError, UnauthorizedError } from '../errors/AppError';
import { auditRepository } from '../repositories/audit.repository';
import { authRepository } from '../repositories/auth.repository';
import { formatJoinedMonthYear } from '../utils/date';
import {
  hashToken,
  parseDurationToMs,
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
} from '../utils/jwt';
import { computeInitials } from '../utils/normalize';
import { hashPassword, verifyPassword } from '../utils/password';

export interface PublicUserDto {
  id: string;
  name: string;
  email: string;
  role: string;
  initials: string;
  location: string;
  joined: string;
  accountCreatedAt: string;
  avatarUrl: string | null;
}

export function toPublicUser(user: User): PublicUserDto {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    initials: user.initials,
    location: user.location,
    joined: user.joined,
    accountCreatedAt: user.accountCreatedAt.toISOString(),
    avatarUrl: user.avatarUrl ?? null,
  };
}

interface RequestContextMeta {
  ipAddress?: string | null;
  userAgent?: string | null;
}

async function issueTokenPair(
  user: User,
  familyId: string,
): Promise<{ accessToken: string; refreshToken: string; refreshTokenId: string; refreshTokenHash: string; expiresAt: Date }> {
  const refreshTokenId = crypto.randomUUID();
  const accessToken = signAccessToken({
    sub: user.id,
    email: user.email,
    role: user.role,
  });
  const refreshToken = signRefreshToken({
    sub: user.id,
    jti: refreshTokenId,
    familyId,
  });
  const refreshTokenHash = hashToken(refreshToken);
  const expiresAt = new Date(Date.now() + parseDurationToMs(env.JWT_REFRESH_EXPIRES_IN));

  return { accessToken, refreshToken, refreshTokenId, refreshTokenHash, expiresAt };
}

export const authService = {
  async register(
    input: { name: string; email: string; password: string; location?: string },
    meta: RequestContextMeta = {},
  ) {
    const email = input.email.trim().toLowerCase();
    const existing = await authRepository.findUserByEmail(email);
    if (existing) {
      throw new ConflictError('An account with this email already exists.', 'EMAIL_IN_USE');
    }

    const now = new Date();
    const passwordHash = await hashPassword(input.password);
    const name = input.name.trim();
    const user = await authRepository.createUserWithDefaults({
      name,
      email,
      passwordHash,
      initials: computeInitials(name),
      location: input.location?.trim() ?? '',
      joined: formatJoinedMonthYear(now),
      accountCreatedAt: now,
    });

    const familyId = crypto.randomUUID();
    const pair = await issueTokenPair(user, familyId);
    await authRepository.createRefreshToken({
      id: pair.refreshTokenId,
      userId: user.id,
      tokenHash: pair.refreshTokenHash,
      familyId,
      expiresAt: pair.expiresAt,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    await auditRepository.log({
      userId: user.id,
      entityType: 'User',
      entityId: user.id,
      action: 'REGISTER',
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return {
      user: toPublicUser(user),
      accessToken: pair.accessToken,
      refreshToken: pair.refreshToken,
    };
  },

  async login(
    input: { email: string; password: string },
    meta: RequestContextMeta = {},
  ) {
    const email = input.email.trim().toLowerCase();
    const user = await authRepository.findUserByEmail(email);
    if (!user) {
      throw new UnauthorizedError('Invalid email or password', 'INVALID_CREDENTIALS');
    }

    const isMatch = await verifyPassword(input.password, user.passwordHash);
    if (!isMatch) {
      throw new UnauthorizedError('Invalid email or password', 'INVALID_CREDENTIALS');
    }

    const familyId = crypto.randomUUID();
    const pair = await issueTokenPair(user, familyId);
    await authRepository.createRefreshToken({
      id: pair.refreshTokenId,
      userId: user.id,
      tokenHash: pair.refreshTokenHash,
      familyId,
      expiresAt: pair.expiresAt,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    await auditRepository.log({
      userId: user.id,
      entityType: 'User',
      entityId: user.id,
      action: 'LOGIN',
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return {
      user: toPublicUser(user),
      accessToken: pair.accessToken,
      refreshToken: pair.refreshToken,
    };
  },

  async refresh(refreshTokenRaw: string, meta: RequestContextMeta = {}) {
    let decoded;
    try {
      decoded = verifyRefreshToken(refreshTokenRaw);
    } catch {
      throw new UnauthorizedError('Invalid or expired refresh token', 'INVALID_REFRESH_TOKEN');
    }

    const tokenHash = hashToken(refreshTokenRaw);
    const stored = await authRepository.findRefreshTokenByHash(tokenHash);
    if (!stored) {
      throw new UnauthorizedError('Refresh token not recognized', 'INVALID_REFRESH_TOKEN');
    }

    // Reuse detection: if an already-revoked token is replayed, revoke the entire token family
    if (stored.revokedAt) {
      await authRepository.revokeRefreshTokenFamily(stored.familyId);
      await auditRepository.log({
        userId: stored.userId,
        entityType: 'RefreshToken',
        entityId: stored.id,
        action: 'REFRESH_TOKEN_REUSE_DETECTED',
        metadata: { familyId: stored.familyId },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });
      throw new UnauthorizedError(
        'Refresh token reuse detected. Please log in again.',
        'REFRESH_TOKEN_REUSED',
      );
    }

    if (stored.expiresAt <= new Date() || stored.userId !== decoded.sub) {
      await authRepository.revokeRefreshTokenByHash(tokenHash);
      throw new UnauthorizedError('Refresh token has expired', 'REFRESH_TOKEN_EXPIRED');
    }

    const pair = await issueTokenPair(stored.user, stored.familyId);
    await authRepository.rotateRefreshToken(stored.id, {
      id: pair.refreshTokenId,
      userId: stored.userId,
      tokenHash: pair.refreshTokenHash,
      familyId: stored.familyId,
      expiresAt: pair.expiresAt,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return {
      accessToken: pair.accessToken,
      refreshToken: pair.refreshToken,
    };
  },

  async logout(
    userId: string,
    input: { refreshToken?: string; allDevices?: boolean },
    meta: RequestContextMeta = {},
  ) {
    if (input.allDevices || !input.refreshToken) {
      await authRepository.revokeAllUserRefreshTokens(userId);
    } else {
      const tokenHash = hashToken(input.refreshToken);
      await authRepository.revokeRefreshTokenByHash(tokenHash);
    }

    await auditRepository.log({
      userId,
      entityType: 'User',
      entityId: userId,
      action: input.allDevices ? 'LOGOUT_ALL' : 'LOGOUT',
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return { loggedOut: true };
  },
};
