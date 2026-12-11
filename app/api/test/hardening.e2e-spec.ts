import type { INestApplication } from '@nestjs/common';
import { as, createTestApp, getDb, newUid } from './helpers/app.js';

const DAY = 86_400_000;

describe('review fixes (e2e, emulator)', () => {
  let app: INestApplication;
  const customersDel = vi.fn(async (_id: string) => ({ deleted: true }));
  beforeAll(async () => {
    app = await createTestApp([['STRIPE', { customers: { del: customersDel }, webhooks: {} }]]);
  });
  afterAll(async () => app.close());
  beforeEach(() => customersDel.mockClear());

  const tx = (over: object = {}) => ({
    type: 'expense', amountCents: 1250, date: '2026-03-10', accountId: 'carteira', categoryId: 'exp-alimentacao', ...over,
  });
  async function user() {
    const uid = newUid();
    const api = as(app, uid);
    await api.get('/me');
    await getDb(app).collection('subscriptions').doc(uid).set({ status: 'active', currentPeriodEnd: Date.now() + DAY });
    return { uid, api };
  }

  // ── I2: null em PATCH nunca é gravado ─────────────────────────────────────
  it.each(['amountCents', 'date', 'accountId', 'categoryId', 'type'])('PATCH /transactions rejects null %s (400)', async (field) => {
    const { api } = await user();
    const t = await api.post('/transactions', tx()).expect(201);
    await api.patch(`/transactions/${t.body.id}`, { [field]: null }).expect(400);
    expect((await api.get('/transactions?month=2026-03').expect(200)).body[0].amountCents).toBe(1250);
  });

  it('PATCH /accounts and /categories reject null name (400) and stay readable', async () => {
    const { api } = await user();
    const acc = await api.post('/accounts', { name: 'X', initialBalanceCents: 0 }).expect(201);
    await api.patch(`/accounts/${acc.body.id}`, { name: null }).expect(400);
    await api.patch(`/accounts/${acc.body.id}`, { initialBalanceCents: null }).expect(400);
    const cat = await api.post('/categories', { name: 'C', type: 'expense', color: '#000000' }).expect(201);
    await api.patch(`/categories/${cat.body.id}`, { name: null }).expect(400);
    await api.get('/accounts').expect(200);
    await api.get('/categories').expect(200);
  });

  it('a note can be cleared by sending an empty string', async () => {
    const { api } = await user();
    const t = await api.post('/transactions', tx({ note: 'Mercado' })).expect(201);
    const up = await api.patch(`/transactions/${t.body.id}`, { note: '' }).expect(200);
    expect(up.body.note).toBeUndefined();
  });

  // ── I5: conta arquivada ───────────────────────────────────────────────────
  it('editing a transaction of an archived account still works; moving INTO an archived account does not', async () => {
    const { api } = await user();
    const old = await api.post('/accounts', { name: 'Velha', initialBalanceCents: 0 }).expect(201);
    const t = await api.post('/transactions', tx({ accountId: old.body.id })).expect(201);
    await api.delete(`/accounts/${old.body.id}`).expect(204);
    await api.patch(`/transactions/${t.body.id}`, { amountCents: 999, note: 'ok' }).expect(200);
    const other = await api.post('/transactions', tx()).expect(201);
    await api.patch(`/transactions/${other.body.id}`, { accountId: old.body.id }).expect(400);
  });

  it('an archived account can be restored, respecting the free-plan limit', async () => {
    const uid = newUid();
    const api = as(app, uid); // plano grátis
    const a = await api.post('/accounts', { name: 'A', initialBalanceCents: 0 }).expect(201);
    await api.post('/accounts', { name: 'B', initialBalanceCents: 0 }).expect(201);
    await api.delete(`/accounts/${a.body.id}`).expect(204);
    await api.post('/accounts', { name: 'C', initialBalanceCents: 0 }).expect(201); // ocupa a vaga
    const res = await api.patch(`/accounts/${a.body.id}`, { archived: false }).expect(403);
    expect(res.body.code).toBe('LIMIT_ACCOUNTS');
    await getDb(app).collection('subscriptions').doc(uid).set({ status: 'active', currentPeriodEnd: Date.now() + DAY });
    const ok = await api.patch(`/accounts/${a.body.id}`, { archived: false }).expect(200);
    expect(ok.body.archived).toBe(false);
  });

  // ── C1: excluir a conta cancela a cobrança ────────────────────────────────
  it('DELETE /me deletes the Stripe customer (cancelling billing) before removing data', async () => {
    const { uid, api } = await user();
    await getDb(app).collection('subscriptions').doc(uid).set({ status: 'active', currentPeriodEnd: Date.now() + DAY, stripeCustomerId: 'cus_del' });
    await api.delete('/me').expect(204);
    expect(customersDel).toHaveBeenCalledWith('cus_del');
    expect((await getDb(app).collection('users').doc(uid).get()).exists).toBe(false);
  });

  it('DELETE /me fails (and keeps the data) if Stripe cannot cancel the billing', async () => {
    const { uid, api } = await user();
    await getDb(app).collection('subscriptions').doc(uid).set({ status: 'active', currentPeriodEnd: Date.now() + DAY, stripeCustomerId: 'cus_fail' });
    customersDel.mockRejectedValueOnce(Object.assign(new Error('boom'), { code: 'api_connection_error' }));
    await api.delete('/me').expect(502);
    expect((await getDb(app).collection(`users/${uid}/categories`).get()).size).toBeGreaterThan(0);
  });

  it('DELETE /me proceeds when the Stripe customer no longer exists', async () => {
    const { uid, api } = await user();
    await getDb(app).collection('subscriptions').doc(uid).set({ status: 'canceled', stripeCustomerId: 'cus_gone' });
    customersDel.mockRejectedValueOnce(Object.assign(new Error('gone'), { code: 'resource_missing' }));
    await api.delete('/me').expect(204);
  });
});
