/**
 * Serverless/deployment features: demo account, shared rate-limit store, cron protection.
 * Requires a running, migrated database (DATABASE_URL).
 */
import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { pool } from '../src/config/db';
import { PostgresRateLimitStore } from '../src/middleware/postgresRateLimitStore';

const app = createApp();

afterAll(async () => {
  await pool.query("DELETE FROM rate_limits WHERE key LIKE 'test:%'");
  await pool.end();
});

describe('demo account', () => {
  let token = '';

  it('logs in without a password and is marked as demo', async () => {
    const res = await request(app).post('/api/auth/demo');
    expect(res.status).toBe(200);
    expect(res.body.data.user.isDemo).toBe(true);
    token = res.body.data.token;
  }, 60_000);

  it('cannot change the shared profile or delete the account', async () => {
    const profile = await request(app).put('/api/health-profile').set('Authorization', `Bearer ${token}`).send({
      age: 30, gender: 'male', smokingStatus: 'never', activityLevel: 'light', occupationExposure: 'indoor',
      outdoorHoursPerDay: 1, hasAsthma: false, hasCopd: false, hasAllergies: false, priorRespiratoryIssues: false,
    });
    expect(profile.status).toBe(403);
    const del = await request(app).delete('/api/auth/account').set('Authorization', `Bearer ${token}`).send({ password: 'x' });
    expect(del.status).toBe(403);
  });

  it('reserves the demo email address', async () => {
    const res = await request(app).post('/api/auth/register').send({ email: 'demo@airguard.invalid', password: 'Airguard123' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('EMAIL_RESERVED');
  });
});

describe('PostgreSQL rate-limit store', () => {
  it('counts hits per key within a window and starts a new window after expiry', async () => {
    const store = new PostgresRateLimitStore('test');
    store.init({ windowMs: 300 } as never);
    const key = `k${Date.now()}`;
    expect((await store.increment(key)).totalHits).toBe(1);
    expect((await store.increment(key)).totalHits).toBe(2);
    expect((await store.increment(`${key}-other`)).totalHits).toBe(1);
    await new Promise((r) => setTimeout(r, 400));
    expect((await store.increment(key)).totalHits).toBe(1);
    await store.resetKey(key);
    expect((await store.increment(key)).totalHits).toBe(1);
  });
});

describe('cron endpoint', () => {
  it('is never callable without the secret', async () => {
    const res = await request(app).get('/api/system/cron/refresh');
    expect([401, 404]).toContain(res.status); // 404 when CRON_SECRET is not configured
  });
});
