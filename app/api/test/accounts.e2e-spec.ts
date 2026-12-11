import type { INestApplication } from '@nestjs/common';
import { as, createTestApp, getDb, newUid } from './helpers/app.js';

const DAY = 86_400_000;

describe('/accounts (e2e, emulator)', () => {
  let app: INestApplication;
  beforeAll(async () => (app = await createTestApp()));
  afterAll(async () => app.close());

  const make = (api: ReturnType<typeof as>, name: string) =>
    api.post('/accounts', { name, initialBalanceCents: 0 });

  it('creates and lists accounts (archived hidden by default)', async () => {
    const api = as(app, newUid());
    const created = await make(api, 'Nubank').expect(201);
    expect(created.body).toMatchObject({ name: 'Nubank', initialBalanceCents: 0, archived: false });
    const list = await api.get('/accounts').expect(200);
    expect(list.body.map((a: any) => a.name)).toEqual(['Nubank']);
  });

  it('blocks the 3rd active account on the free plan with LIMIT_ACCOUNTS', async () => {
    const api = as(app, newUid());
    await make(api, 'A').expect(201);
    await make(api, 'B').expect(201);
    const res = await make(api, 'C').expect(403);
    expect(res.body.code).toBe('LIMIT_ACCOUNTS');
  });

  it('lets premium create a 3rd account', async () => {
    const uid = newUid();
    await getDb(app).collection('subscriptions').doc(uid).set({ status: 'active', currentPeriodEnd: Date.now() + DAY });
    const api = as(app, uid);
    for (const n of ['A', 'B', 'C']) await make(api, n).expect(201);
  });

  it('archiving frees a slot on the free plan and hides the account', async () => {
    const api = as(app, newUid());
    const a = await make(api, 'A').expect(201);
    await make(api, 'B').expect(201);
    await api.delete(`/accounts/${a.body.id}`).expect(204);
    await make(api, 'C').expect(201);
    const active = await api.get('/accounts').expect(200);
    expect(active.body.map((x: any) => x.name).sort()).toEqual(['B', 'C']);
    const all = await api.get('/accounts?archived=true').expect(200);
    expect(all.body).toHaveLength(3);
  });

  it("returns 404 when touching another user's account", async () => {
    const owner = as(app, newUid());
    const intruder = as(app, newUid());
    const acc = await make(owner, 'Mine').expect(201);
    await intruder.patch(`/accounts/${acc.body.id}`, { name: 'x' }).expect(404);
    await intruder.delete(`/accounts/${acc.body.id}`).expect(404);
  });

  it('validates input', async () => {
    const api = as(app, newUid());
    await api.post('/accounts', { name: '', initialBalanceCents: 0 }).expect(400);
    await api.post('/accounts', { name: 'x'.repeat(41), initialBalanceCents: 0 }).expect(400);
    await api.post('/accounts', { name: 'ok', initialBalanceCents: 1.5 }).expect(400);
    await api.post('/accounts', { name: 'ok', initialBalanceCents: 0, uid: 'attacker' }).expect(400);
  });

  it('downgrade: expired premium keeps 3 accounts readable but cannot create more', async () => {
    const uid = newUid();
    const db = getDb(app);
    await db.collection('subscriptions').doc(uid).set({ status: 'active', currentPeriodEnd: Date.now() + DAY });
    const api = as(app, uid);
    for (const n of ['A', 'B', 'C']) await make(api, n).expect(201);
    await db.collection('subscriptions').doc(uid).set({ status: 'canceled', currentPeriodEnd: Date.now() - DAY });
    expect((await api.get('/accounts').expect(200)).body).toHaveLength(3);
    await make(api, 'D').expect(403);
  });
});
