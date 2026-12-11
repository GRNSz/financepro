import type { INestApplication } from '@nestjs/common';
import Stripe from 'stripe';
import request from 'supertest';
import { as, createTestApp, getDb, newUid } from './helpers/app.js';

process.env.STRIPE_WEBHOOK_SECRET = 'whsec_test';
process.env.STRIPE_PRICE_MONTHLY = 'price_month';
process.env.STRIPE_PRICE_YEARLY = 'price_year';
process.env.APP_URL = 'https://app.example';

const DAY = 86_400_000;
const SECRET = 'whsec_test';
const realStripe = new Stripe('sk_test_placeholder');

describe('/billing (e2e, emulator)', () => {
  let app: INestApplication;
  const checkoutCreate = vi.fn(async (_args: any) => ({ url: 'https://checkout.stripe.test/s1' }));
  const portalCreate = vi.fn(async (_args: any) => ({ url: 'https://portal.stripe.test/p1' }));
  /** Estado "real" das assinaturas no Stripe: é o que subscriptions.retrieve devolve. */
  const live = new Map<string, any>();
  const retrieve = vi.fn(async (id: string) => {
    if (!live.has(id)) throw Object.assign(new Error('No such subscription'), { code: 'resource_missing' });
    return live.get(id);
  });
  const fakeStripe = {
    checkout: { sessions: { create: checkoutCreate } },
    billingPortal: { sessions: { create: portalCreate } },
    subscriptions: { retrieve },
    webhooks: realStripe.webhooks,
  };

  beforeAll(async () => (app = await createTestApp([['STRIPE', fakeStripe]])));
  afterAll(async () => app.close());
  beforeEach(() => { vi.clearAllMocks(); live.clear(); });

  /** Cria o usuário (bootstrap) — o webhook ignora uids sem users/{uid}. */
  async function user() {
    const uid = newUid();
    await as(app, uid).get('/me');
    return uid;
  }
  const subObject = (uid: string | null, o: Record<string, unknown> = {}) => ({
    id: 'sub_1', object: 'subscription', customer: 'cus_1', status: 'active',
    current_period_end: Math.floor((Date.now() + DAY) / 1000), cancel_at_period_end: false,
    metadata: uid ? { uid } : {}, ...o,
  });
  /** `isLive: false` simula um evento atrasado cujo conteúdo já não é o estado atual no Stripe. */
  const subEvent = (id: string, type: string, uid: string | null, o: Record<string, unknown> = {}, created = 1_000, isLive = true) => {
    const object = subObject(uid, o);
    if (isLive) live.set(object.id as string, object);
    return { id, object: 'event', type, created, data: { object } };
  };
  const send = (ev: object, secret = SECRET) => {
    const payload = JSON.stringify(ev);
    const header = realStripe.webhooks.generateTestHeaderString({ payload, secret });
    return request(app.getHttpServer()).post('/billing/webhook').set('Content-Type', 'application/json').set('stripe-signature', header).send(payload);
  };
  const subDoc = async (uid: string) => (await getDb(app).collection('subscriptions').doc(uid).get()).data();

  it('rejects an invalid signature (400) and writes nothing', async () => {
    const uid = await user();
    await send(subEvent('evt_bad', 'customer.subscription.updated', uid), 'whsec_wrong').expect(400);
    expect(await subDoc(uid)).toBeUndefined();
    expect((await getDb(app).collection('stripe_events').doc('evt_bad').get()).exists).toBe(false);
  });

  it('rejects a missing signature header with 400', async () => {
    await request(app.getHttpServer()).post('/billing/webhook').set('Content-Type', 'application/json').send('{}').expect(400);
  });

  it('subscription.updated grants premium (visible in /me)', async () => {
    const uid = await user();
    await send(subEvent('evt_ok1', 'customer.subscription.updated', uid)).expect(200);
    expect(await subDoc(uid)).toMatchObject({ status: 'active', stripeCustomerId: 'cus_1', stripeSubscriptionId: 'sub_1' });
    expect((await as(app, uid).get('/me').expect(200)).body.plan).toBe('premium');
  });

  it('ignores a duplicate event id', async () => {
    const uid = await user();
    await send(subEvent('evt_dup', 'customer.subscription.updated', uid, {}, 1_000)).expect(200);
    const res = await send(subEvent('evt_dup', 'customer.subscription.updated', uid, { status: 'canceled' }, 2_000)).expect(200);
    expect(res.body.result).toBe('duplicate');
    expect((await subDoc(uid))!.status).toBe('active');
  });

  // I1(a): a ordem de entrega não importa — o estado gravado é sempre o ATUAL no Stripe.
  it('same-second events in the wrong order still end in the real current state', async () => {
    const uid = await user();
    await send(subEvent('evt_upd', 'customer.subscription.updated', uid, { status: 'active' }, 1_000)).expect(200);
    // chega depois um evento "created" do mesmo segundo, com conteúdo velho (incomplete); o Stripe já diz "active"
    const stale = subEvent('evt_crt', 'customer.subscription.created', uid, { status: 'incomplete' }, 1_000, false);
    await send(stale).expect(200);
    expect((await subDoc(uid))!.status).toBe('active');
    expect(retrieve).toHaveBeenCalledWith('sub_1');
    expect((await as(app, uid).get('/me').expect(200)).body.plan).toBe('premium');
  });

  it('an old event arriving late does not regress state', async () => {
    const uid = await user();
    await send(subEvent('evt_new', 'customer.subscription.updated', uid, { status: 'active' }, 2_000)).expect(200);
    await send(subEvent('evt_old', 'customer.subscription.updated', uid, { status: 'canceled' }, 1_000, false)).expect(200);
    expect((await subDoc(uid))!.status).toBe('active');
  });

  // I1(b): eventos de OUTRA assinatura não sobrescrevem a vigente
  it('events of a different, older subscription do not overwrite the live one', async () => {
    const uid = await user();
    await send(subEvent('evt_b', 'customer.subscription.updated', uid, { id: 'sub_B', status: 'active' }, 2_000)).expect(200);
    const res = await send(subEvent('evt_a', 'customer.subscription.deleted', uid, { id: 'sub_A', status: 'canceled' }, 3_000)).expect(200);
    expect(res.body.result).toBe('ignored');
    expect(await subDoc(uid)).toMatchObject({ stripeSubscriptionId: 'sub_B', status: 'active' });
  });

  it('a new subscription replaces a terminal (canceled) one', async () => {
    const uid = await user();
    await send(subEvent('evt_a1', 'customer.subscription.deleted', uid, { id: 'sub_A', status: 'canceled' }, 1_000)).expect(200);
    await send(subEvent('evt_b1', 'customer.subscription.created', uid, { id: 'sub_B', status: 'active' }, 2_000)).expect(200);
    expect(await subDoc(uid)).toMatchObject({ stripeSubscriptionId: 'sub_B', status: 'active' });
  });

  it('subscription.deleted marks it canceled and drops premium', async () => {
    const uid = await user();
    await send(subEvent('evt_c1', 'customer.subscription.updated', uid, {}, 1_000)).expect(200);
    await send(subEvent('evt_c2', 'customer.subscription.deleted', uid, { status: 'canceled' }, 2_000)).expect(200);
    expect((await subDoc(uid))!.status).toBe('canceled');
    expect((await as(app, uid).get('/me').expect(200)).body.plan).toBe('free');
  });

  it('resolves the user by stripeCustomerId when metadata.uid is absent', async () => {
    const uid = await user();
    await getDb(app).collection('subscriptions').doc(uid).set({ stripeCustomerId: 'cus_known', status: 'incomplete', lastEventCreated: 0 });
    await send(subEvent('evt_cus', 'customer.subscription.updated', null, { customer: 'cus_known' })).expect(200);
    expect((await subDoc(uid))!.status).toBe('active');
  });

  it('an event with no identifiable user is ignored without a 500', async () => {
    const res = await send(subEvent('evt_nouid', 'customer.subscription.updated', null, { customer: 'cus_nobody' })).expect(200);
    expect(res.body.result).toBe('ignored');
  });

  // C1: não recria assinatura "órfã" para um usuário que já excluiu a conta
  it('ignores events for a uid whose account no longer exists', async () => {
    const uid = newUid(); // nunca passou pelo /me: sem users/{uid}
    const res = await send(subEvent('evt_orphan', 'customer.subscription.updated', uid)).expect(200);
    expect(res.body.result).toBe('ignored');
    expect(await subDoc(uid)).toBeUndefined();
  });

  it('checkout.session.completed only stores ids; it never grants premium', async () => {
    const uid = await user();
    const ev = { id: 'evt_cs', object: 'event', type: 'checkout.session.completed', created: 1_000,
      data: { object: { id: 'cs_1', object: 'checkout.session', client_reference_id: uid, customer: 'cus_9', subscription: 'sub_9', payment_status: 'paid' } } };
    await send(ev).expect(200);
    expect(await subDoc(uid)).toMatchObject({ stripeCustomerId: 'cus_9', stripeSubscriptionId: 'sub_9' });
    expect((await as(app, uid).get('/me').expect(200)).body.plan).toBe('free');
  });

  it('POST /billing/checkout requires auth and ignores/rejects client-sent uid or plan', async () => {
    await request(app.getHttpServer()).post('/billing/checkout').send({ interval: 'month' }).expect(401);
    const api = as(app, newUid());
    await api.post('/billing/checkout', { interval: 'month', uid: 'attacker' }).expect(400);
    await api.post('/billing/checkout', { interval: 'month', plan: 'pro' }).expect(400);
    await api.post('/billing/checkout', { interval: 'week' }).expect(400);
  });

  it('creates a subscription checkout session for the token uid', async () => {
    const uid = newUid();
    const res = await as(app, uid).post('/billing/checkout', { interval: 'year' }).expect(201);
    expect(res.body).toEqual({ url: 'https://checkout.stripe.test/s1' });
    expect(checkoutCreate).toHaveBeenCalledWith(expect.objectContaining({
      mode: 'subscription', client_reference_id: uid,
      line_items: [{ price: 'price_year', quantity: 1 }],
      subscription_data: { metadata: { uid } },
      success_url: 'https://app.example/ajustes/plano?checkout=success',
      cancel_url: 'https://app.example/ajustes/plano?checkout=cancel',
    }));
  });

  it('refuses a new checkout for someone already premium (409)', async () => {
    const uid = newUid();
    await getDb(app).collection('subscriptions').doc(uid).set({ status: 'active', currentPeriodEnd: Date.now() + DAY });
    const res = await as(app, uid).post('/billing/checkout', { interval: 'month' }).expect(409);
    expect(res.body.code).toBe('ALREADY_PREMIUM');
  });

  // I1(b): past_due/unpaid ainda é uma assinatura viva — novo checkout cobraria em dobro
  it.each(['past_due', 'unpaid'])('refuses a new checkout while a %s subscription exists (409, use the portal)', async (status) => {
    const uid = newUid();
    await getDb(app).collection('subscriptions').doc(uid).set({ status, stripeSubscriptionId: 'sub_x', stripeCustomerId: 'cus_x', currentPeriodEnd: Date.now() - DAY });
    const res = await as(app, uid).post('/billing/checkout', { interval: 'month' }).expect(409);
    expect(res.body.code).toBe('SUBSCRIPTION_EXISTS');
  });

  it('allows a new checkout after a canceled subscription', async () => {
    const uid = newUid();
    await getDb(app).collection('subscriptions').doc(uid).set({ status: 'canceled', stripeSubscriptionId: 'sub_x', stripeCustomerId: 'cus_x', currentPeriodEnd: Date.now() - DAY });
    await as(app, uid).post('/billing/checkout', { interval: 'month' }).expect(201);
  });

  it('portal: 409 without a Stripe customer, url with one', async () => {
    const uid = newUid();
    await as(app, uid).post('/billing/portal').expect(409);
    await getDb(app).collection('subscriptions').doc(uid).set({ stripeCustomerId: 'cus_p', status: 'canceled' });
    const res = await as(app, uid).post('/billing/portal').expect(201);
    expect(res.body).toEqual({ url: 'https://portal.stripe.test/p1' });
    expect(portalCreate).toHaveBeenCalledWith(expect.objectContaining({ customer: 'cus_p', return_url: 'https://app.example/ajustes/plano' }));
  });
});
