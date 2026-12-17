import crypto from 'node:crypto';
import request from 'supertest';
import { createApp } from '../../src/app';
import { prisma } from '../../src/config/prisma';

export const app = createApp();

export async function createTestUser(label = 'user') {
  const email = `${label}-${crypto.randomUUID().slice(0, 8)}@ledgerly.test`;
  const password = 'TestPassword@123';
  const res = await request(app).post('/api/auth/register').send({
    name: 'Test Ledgerly User',
    email,
    password,
    location: 'Bengaluru, India',
  });

  if (res.status !== 201) {
    throw new Error(`Failed to register test user: ${res.status} ${JSON.stringify(res.body)}`);
  }

  return {
    email,
    password,
    user: res.body.user as { id: string; email: string; name: string; initials: string },
    accessToken: res.body.accessToken as string,
    refreshToken: res.body.refreshToken as string,
  };
}

export async function cleanupTestUser(userId: string) {
  await prisma.user.deleteMany({
    where: { id: userId },
  });
}
