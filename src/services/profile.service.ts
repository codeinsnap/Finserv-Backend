import { ConflictError, NotFoundError } from '../errors/AppError';
import { auditRepository } from '../repositories/audit.repository';
import { authRepository } from '../repositories/auth.repository';
import { computeInitials } from '../utils/normalize';
import { toPublicUser } from './auth.service';

export const profileService = {
  async getProfile(userId: string) {
    const user = await authRepository.findUserById(userId);
    if (!user) {
      throw new NotFoundError('User profile not found');
    }
    return toPublicUser(user);
  },

  async updateProfile(
    userId: string,
    input: { name: string; email: string; location: string; avatarUrl?: string | null },
    meta: { ipAddress?: string | null; userAgent?: string | null } = {},
  ) {
    const current = await authRepository.findUserById(userId);
    if (!current) {
      throw new NotFoundError('User profile not found');
    }

    const normalizedEmail = input.email.trim().toLowerCase();
    if (normalizedEmail !== current.email.toLowerCase()) {
      const emailOwner = await authRepository.findUserByEmail(normalizedEmail);
      if (emailOwner && emailOwner.id !== userId) {
        throw new ConflictError('Email address is already in use.', 'EMAIL_IN_USE');
      }
    }

    const trimmedName = input.name.trim();
    const updated = await authRepository.updateUserProfile(userId, {
      name: trimmedName,
      email: normalizedEmail,
      location: input.location.trim(),
      initials: computeInitials(trimmedName),
      avatarUrl: input.avatarUrl,
    });

    await auditRepository.log({
      userId,
      entityType: 'User',
      entityId: userId,
      action: 'PROFILE_UPDATED',
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return toPublicUser(updated);
  },
};
