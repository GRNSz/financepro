import type { INestApplication } from '@nestjs/common';
import { as, createTestApp, getDb, newUid } from './helpers/app.js';

const DAY = 86_400_000;
const monthsAgo = (n: number) => {
  const d = new Date(Date.now() - 3 * 3600_000);
  const idx = d.getUTCFullYear() * 12 + d.getUTCMonth() - n;
  return `${Math.floor(idx / 12)}-${String((idx % 12) + 1).padStart(2, '0')}`;
};

describe('/transactions (e2e, emulator)', () => {
  let app: INestApplication;
  beforeAll(async () => (app = await createTestApp()));
  afterAll(async () => app.close());

  const tx = (over: object = {}) => ({
    type: 'expense', amountCents: 1250, date: '2026-03-10',
    accountId: 'carteira', categoryId: 'exp-alimentacao', note: 'Mercado', ...over,
  });
  // Premium por padrão: datas fixas de 2026 não podem depender da janela de 12 meses do plano grátis.
  async function user(premium = true) {
    const uid = newUid();
    const api = as(app, uid);
    await api.get('/me');
    if (premium) await getDb(app).collection('subscriptions').doc(uid).set({ status: 'active', currentPeriodEnd: Date.now() + DAY });
    return { uid, api };
  }

  it('creates, lists by month, filters, edits and deletes', async () => {
    const { api } = await user();
    const a = await api.post('/transactions', tx()).expect(201);
    expect(a.body).toMatchObject({ type: 'expense', amountCents: 1250, date: '2026-03-10', note: 'Mercado' });
    await api.post('/transactions', tx({ date: '2026-03-20', categoryId: 'exp-lazer' })).expect(201);
    await api.post('/transactions', tx({ date: '2026-04-01' })).expect(201);
    const march = await api.get('/transactions?month=2026-03').expect(200);
    expect(march.body.map((t: any) => t.date)).toEqual(['2026-03-20', '2026-03-10']);
    const filtered = await api.get('/transactions?month=2026-03&categoryId=exp-lazer').expect(200);
    expect(filtered.body).toHaveLength(1);
    const up = await api.patch(`/transactions/${a.body.id}`, { amountCents: 999 }).expect(200);
    expect(up.body.amountCents).toBe(999);
    await api.delete(`/transactions/${a.body.id}`).expect(204);
    expect((await api.get('/transactions?month=2026-03').expect(200)).body).toHaveLength(1);
  });

  it.each([0, -5, 10.5, '12', 'abc', 1_000_000_000])('rejects amountCents %j', async (amountCents) => {
    const { api } = await user();
    await api.post('/transactions', tx({ amountCents })).expect(400);
  });

  it.each(['2026-02-30', '2026-13-01', '2026-1-1', '10/03/2026', ''])('rejects date %j', async (date) => {
    const { api } = await user();
    await api.post('/transactions', tx({ date })).expect(400);
  });

  it('rejects extra fields (uid) and notes over 140 chars', async () => {
    const { api } = await user();
    await api.post('/transactions', tx({ uid: 'x' })).expect(400);
    await api.post('/transactions', tx({ note: 'x'.repeat(141) })).expect(400);
  });

  it("returns 404 for another user's accountId/categoryId", async () => {
    const { api } = await user();
    const other = as(app, newUid());
    const acc = await other.post('/accounts', { name: 'Alheia', initialBalanceCents: 0 }).expect(201);
    await api.post('/transactions', tx({ accountId: acc.body.id })).expect(404);
    const cat = await other.post('/categories', { name: 'X', type: 'expense', color: '#000000' }).expect(201);
    await api.post('/transactions', tx({ categoryId: cat.body.id })).expect(404);
  });

  it('rejects a category whose type differs from the transaction type', async () => {
    const { api } = await user();
    await api.post('/transactions', tx({ type: 'income' })).expect(400); // exp-alimentacao é de despesa
  });

  it('rejects an archived account', async () => {
    const { api } = await user();
    const acc = await api.post('/accounts', { name: 'Velha', initialBalanceCents: 0 }).expect(201);
    await api.delete(`/accounts/${acc.body.id}`).expect(204);
    await api.post('/transactions', tx({ accountId: acc.body.id })).expect(400);
  });

  it("returns 404 on GET/PATCH/DELETE of another user's transaction", async () => {
    const { api } = await user();
    const t = await api.post('/transactions', tx()).expect(201);
    const { api: intruder } = await user();
    expect((await intruder.get('/transactions?month=2026-03').expect(200)).body).toEqual([]);
    await intruder.patch(`/transactions/${t.body.id}`, { amountCents: 1 }).expect(404);
    await intruder.delete(`/transactions/${t.body.id}`).expect(404);
  });

  it('free plan cannot read a month 12+ months back (LIMIT_HISTORY); premium can', async () => {
    const { uid, api } = await user(false);
    const res = await api.get(`/transactions?month=${monthsAgo(13)}`).expect(403);
    expect(res.body.code).toBe('LIMIT_HISTORY');
    await api.get(`/transactions?month=${monthsAgo(11)}`).expect(200);
    await getDb(app).collection('subscriptions').doc(uid).set({ status: 'active', currentPeriodEnd: Date.now() + DAY });
    await api.get(`/transactions?month=${monthsAgo(13)}`).expect(200);
  });

  it('CSV export: premium only, with formula-injection neutralized', async () => {
    const { uid, api } = await user(false);
    const cur = monthsAgo(0);
    await api.post('/transactions', tx({ date: `${cur}-10`, note: '=HYPERLINK("http://evil")' })).expect(201);
    const denied = await api.get(`/transactions/export.csv?month=${cur}`).expect(403);
    expect(denied.body.code).toBe('PREMIUM_REQUIRED');
    await getDb(app).collection('subscriptions').doc(uid).set({ status: 'active', currentPeriodEnd: Date.now() + DAY });
    const res = await api.get(`/transactions/export.csv?month=${cur}`).expect(200);
    expect(res.headers['content-type']).toContain('text/csv');
    const lines = res.text.replace(/^\uFEFF/, '').trim().split(/\r?\n/);
    expect(lines[0]).toBe('date;type;amount;category;account;note');
    expect(lines[1]).toContain("'=HYPERLINK");
    expect(lines[1].startsWith(`${cur}-10;expense;12,50;Alimentação;Carteira;`)).toBe(true);
  });
});
