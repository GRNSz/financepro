import type { INestApplication } from '@nestjs/common';
import { as, createTestApp, getDb, newUid } from './helpers/app.js';

describe('/categories (e2e, emulator)', () => {
  let app: INestApplication;
  beforeAll(async () => (app = await createTestApp()));
  afterAll(async () => app.close());

  const body = (over: object = {}) => ({ name: 'Pets', type: 'expense', color: '#112233', ...over });

  it('creates and lists', async () => {
    const uid = newUid();
    const api = as(app, uid);
    await api.get('/me'); // bootstrap
    const c = await api.post('/categories', body()).expect(201);
    expect(c.body).toMatchObject({ name: 'Pets', type: 'expense', color: '#112233' });
    const list = await api.get('/categories').expect(200);
    expect(list.body).toHaveLength(9);
    expect(list.body.find((x: any) => x.id === c.body.id)).toBeTruthy();
  });

  it('rejects invalid color and type', async () => {
    const api = as(app, newUid());
    await api.post('/categories', body({ color: 'red' })).expect(400);
    await api.post('/categories', body({ type: 'transfer' })).expect(400);
    await api.post('/categories', body({ name: '' })).expect(400);
  });

  it('PATCH updates name/color but never type', async () => {
    const api = as(app, newUid());
    const c = await api.post('/categories', body()).expect(201);
    const ok = await api.patch(`/categories/${c.body.id}`, { name: 'Bichos', color: '#AABBCC' }).expect(200);
    expect(ok.body).toMatchObject({ name: 'Bichos', color: '#AABBCC', type: 'expense' });
    await api.patch(`/categories/${c.body.id}`, { type: 'income' }).expect(400);
  });

  it('DELETE returns 409 CATEGORY_IN_USE when a transaction uses it, 204 otherwise', async () => {
    const uid = newUid();
    const api = as(app, uid);
    const used = await api.post('/categories', body({ name: 'Usada' })).expect(201);
    const free = await api.post('/categories', body({ name: 'Livre' })).expect(201);
    await getDb(app).collection(`users/${uid}/transactions`).add({ categoryId: used.body.id, amountCents: 100 });
    const res = await api.delete(`/categories/${used.body.id}`).expect(409);
    expect(res.body.code).toBe('CATEGORY_IN_USE');
    await api.delete(`/categories/${free.body.id}`).expect(204);
  });

  it("returns 404 on another user's category", async () => {
    const owner = as(app, newUid());
    const intruder = as(app, newUid());
    const c = await owner.post('/categories', body()).expect(201);
    await intruder.patch(`/categories/${c.body.id}`, { name: 'x' }).expect(404);
    await intruder.delete(`/categories/${c.body.id}`).expect(404);
  });
});
