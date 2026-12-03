/**
 * Integration tests for authentication. Requires a running, migrated database
 * (DATABASE_URL). Each run uses a unique email so tests do not collide.
 */
import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { pool } from '../src/config/db';

const app = createApp();
const email = `test_${Date.now()}@airguard.test`;
const password = 'Str0ngPassw0rd';
let token = '';

afterAll(async () => {
  await pool.query('DELETE FROM users WHERE email LIKE $1', ['test_%@airguard.test']);
  await pool.end();
});

describe('auth', () => {
  it('rejects a weak password with field-level errors', async () => {
    const res = await request(app).post('/api/auth/register').send({ email, password: 'short' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details[0].field).toBe('password');
  });

  it('registers a new user and never returns the password hash', async () => {
    const res = await request(app).post('/api/auth/register').send({ email, password, displayName: 'Test' });
    expect(res.status).toBe(201);
    expect(res.body.data.user.email).toBe(email);
    expect(res.body.data.token).toBeTypeOf('string');
    expect(JSON.stringify(res.body)).not.toContain('password');
  });

  it('refuses duplicate registration', async () => {
    const res = await request(app).post('/api/auth/register').send({ email, password });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('EMAIL_TAKEN');
  });

  it('rejects a wrong password with a generic message', async () => {
    const res = await request(app).post('/api/auth/login').send({ email, password: 'Wr0ngPassword' });
    expect(res.status).toBe(401);
    expect(res.body.error.message).toBe('Incorrect email or password');
  });

  it('logs in and accesses a protected route', async () => {
    const login = await request(app).post('/api/auth/login').send({ email: email.toUpperCase(), password });
    expect(login.status).toBe(200);
    token = login.body.data.token;

    const me = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${token}`);
    expect(me.status).toBe(200);
    expect(me.body.data.user.email).toBe(email);
  });

  it('blocks protected routes without or with a tampered token', async () => {
    expect((await request(app).get('/api/auth/me')).status).toBe(401);
    const tampered = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${token}x`);
    expect(tampered.status).toBe(401);
    expect(tampered.body.error.code).toBe('INVALID_TOKEN');
  });

  it('deletes the account after password confirmation', async () => {
    const res = await request(app).delete('/api/auth/account').set('Authorization', `Bearer ${token}`).send({ password });
    expect(res.status).toBe(204);
    const me = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${token}`);
    expect(me.status).toBe(401);
  });

  it('returns JSON 404 for unknown routes', async () => {
    const res = await request(app).get('/api/does-not-exist');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });
});
