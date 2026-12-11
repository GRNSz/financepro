import type { INestApplication } from '@nestjs/common';
import { as, createTestApp, getDb, newUid } from './helpers/app.js';

const DAY = 86_400_000;

describe('/summary (e2e, emulator)', () => {
  let app: INestApplication;
  beforeAll(async () => (app = await createTestApp()));
  afterAll(async () => app.close());

  async function user() {
    const uid = newUid();
    const api = as(app, uid);
    await api.get('/me');
    await getDb(app).collection('subscriptions').doc(uid).set({ status: 'active', currentPeriodEnd: Date.now() + DAY });
    return api;
  }
  const add = (api: ReturnType<typeof as>, type: string, amountCents: number, date: string, categoryId: string) =>
    api.post('/transactions', { type, amountCents, date, accountId: 'carteira', categoryId }).expect(201);

  it('computes exact totals, byCategory (expenses only, desc) and account balance', async () => {
    const api = await user();
    await api.patch('/accounts/carteira', { initialBalanceCents: 10_000 }).expect(200);
    await add(api, 'income', 500_000, '2026-02-05', 'inc-salario');
    await add(api, 'income', 20_000, '2026-02-10', 'inc-outros');
    await add(api, 'expense', 30_000, '2026-02-11', 'exp-moradia');
    await add(api, 'expense', 12_000, '2026-02-12', 'exp-alimentacao');
    await add(api, 'expense', 8_000, '2026-02-13', 'exp-alimentacao');
    await add(api, 'expense', 99_900, '2026-03-01', 'exp-lazer'); // outro mês: fora do mês, dentro do saldo de março
    const feb = (await api.get('/summary?month=2026-02').expect(200)).body;
    expect(feb).toMatchObject({
      month: '2026-02', incomeCents: 520_000, expenseCents: 50_000, balanceCents: 470_000,
      accountsBalanceCents: 10_000 + 520_000 - 50_000,
    });
    expect(feb.byCategory.map((c: any) => [c.name, c.totalCents])).toEqual([
      ['Moradia', 30_000], ['Alimentação', 20_000],
    ]);
    expect(feb.byCategory[0]).toHaveProperty('color');
    const mar = (await api.get('/summary?month=2026-03').expect(200)).body;
    expect(mar.expenseCents).toBe(99_900);
    expect(mar.accountsBalanceCents).toBe(10_000 + 520_000 - 50_000 - 99_900);
  });

  it('puts 2026-01-31 and 2026-02-01 in different months', async () => {
    const api = await user();
    await add(api, 'expense', 100, '2026-01-31', 'exp-outros');
    await add(api, 'expense', 200, '2026-02-01', 'exp-outros');
    expect((await api.get('/summary?month=2026-01').expect(200)).body.expenseCents).toBe(100);
    expect((await api.get('/summary?month=2026-02').expect(200)).body.expenseCents).toBe(200);
  });

  it('empty month returns zeros and an empty byCategory', async () => {
    const api = await user();
    const res = (await api.get('/summary?month=2026-05').expect(200)).body;
    expect(res).toMatchObject({ incomeCents: 0, expenseCents: 0, balanceCents: 0, byCategory: [] });
  });

  it('rejects invalid month and applies the free history window', async () => {
    const api = await user();
    await api.get('/summary?month=2026-13').expect(400);
    await api.get('/summary').expect(400);
    const free = as(app, newUid());
    await free.get('/me');
    const res = await free.get('/summary?month=2015-01').expect(403);
    expect(res.body.code).toBe('LIMIT_HISTORY');
  });
});
