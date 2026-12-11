import type { INestApplication } from '@nestjs/common';
import { as, createTestApp, deletedAuthUsers, getDb, newUid } from './helpers/app.js';

describe('/me (e2e, emulator)', () => {
  let app: INestApplication;
  beforeAll(async () => (app = await createTestApp()));
  afterAll(async () => app.close());

  it('bootstraps 8 categories and 1 account on first access', async () => {
    const uid = newUid();
    const res = await as(app, uid).get('/me').expect(200);
    expect(res.body).toMatchObject({ uid, currency: 'BRL', plan: 'free' });
    expect(res.body.limits).toEqual({ maxActiveAccounts: 2, historyMonths: 12, csv: false });
    const db = getDb(app);
    expect((await db.collection(`users/${uid}/categories`).get()).size).toBe(8);
    expect((await db.collection(`users/${uid}/accounts`).get()).size).toBe(1);
  });

  it('is idempotent across sequential and concurrent calls', async () => {
    const uid = newUid();
    const api = as(app, uid);
    await api.get('/me').expect(200);
    await Promise.all([api.get('/me'), api.get('/me'), api.get('/me')]);
    const db = getDb(app);
    expect((await db.collection(`users/${uid}/categories`).get()).size).toBe(8);
    expect((await db.collection(`users/${uid}/accounts`).get()).size).toBe(1);
  });

  it('rejects a missing token', async () => {
    const request = (await import('supertest')).default;
    await request(app.getHttpServer()).get('/me').expect(401);
  });

  it('DELETE /me removes the user data and auth user, leaving others untouched', async () => {
    const a = newUid();
    const b = newUid();
    await as(app, a).get('/me');
    await as(app, b).get('/me');
    const db = getDb(app);
    await db.collection('subscriptions').doc(a).set({ status: 'active' });
    await as(app, a).delete('/me').expect(204);
    expect((await db.collection(`users/${a}/categories`).get()).size).toBe(0);
    expect((await db.collection('users').doc(a).get()).exists).toBe(false);
    expect((await db.collection('subscriptions').doc(a).get()).exists).toBe(false);
    expect(deletedAuthUsers).toContain(a);
    expect((await db.collection(`users/${b}/categories`).get()).size).toBe(8);
  });
});
