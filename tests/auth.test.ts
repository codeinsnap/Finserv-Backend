import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { prisma } from '../src/config/prisma';
import { app, cleanupTestUser, createTestUser } from './helpers/testUtils';

describe('Authentication & Profile Flows', () => {
  const createdUserIds: string[] = [];

  afterAll(async () => {
    for (const id of createdUserIds) {
      await cleanupTestUser(id);
    }
    await prisma.$disconnect();
  });

  it('registers user with default goals, logs in, rotates refresh token, detects reuse, and updates profile', async () => {
    const registered = await createTestUser('auth');
    createdUserIds.push(registered.user.id);

    expect(registered.user.initials).toBe('TL');
    expect(registered.accessToken).toBeTruthy();
    expect(registered.refreshToken).toBeTruthy();

    // Default goals should be created
    const goals = await prisma.dashboardGoal.findMany({
      where: { userId: registered.user.id },
    });
    expect(goals.length).toBe(5);

    // Login
    const loginRes = await request(app).post('/api/auth/login').send({
      email: registered.email,
      password: registered.password,
    });
    expect(loginRes.status).toBe(200);
    expect(loginRes.body.accessToken).toBeTruthy();

    // Refresh token rotation
    const refresh1 = loginRes.body.refreshToken as string;
    const refreshRes = await request(app)
      .post('/api/auth/refresh')
      .send({ refreshToken: refresh1 });
    expect(refreshRes.status).toBe(200);
    expect(refreshRes.body.refreshToken).toBeTruthy();
    expect(refreshRes.body.refreshToken).not.toBe(refresh1);

    // Reuse detection: replaying old refresh1 must fail with 401 and revoke the family
    const replayRes = await request(app)
      .post('/api/auth/refresh')
      .send({ refreshToken: refresh1 });
    expect(replayRes.status).toBe(401);

    const familyCheckRes = await request(app)
      .post('/api/auth/refresh')
      .send({ refreshToken: refreshRes.body.refreshToken });
    expect(familyCheckRes.status).toBe(401);

    // Profile GET & PUT
    const profileGet = await request(app)
      .get('/api/profile')
      .set('Authorization', `Bearer ${loginRes.body.accessToken}`);
    expect(profileGet.status).toBe(200);
    expect(profileGet.body.email).toBe(registered.email);

    const profilePut = await request(app)
      .put('/api/profile')
      .set('Authorization', `Bearer ${loginRes.body.accessToken}`)
      .send({
        name: 'Priya Sharma',
        email: registered.email,
        location: 'Pune, India',
      });
    expect(profilePut.status).toBe(200);
    expect(profilePut.body.initials).toBe('PS');
    expect(profilePut.body.location).toBe('Pune, India');

    // Logout
    const logoutRes = await request(app)
      .post('/api/auth/logout')
      .set('Authorization', `Bearer ${loginRes.body.accessToken}`)
      .send({ allDevices: true });
    expect(logoutRes.status).toBe(200);
  });
});
