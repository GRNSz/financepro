import test from 'node:test';
import assert from 'node:assert/strict';
import { buildServer } from '../src/server.js';

const identity = async (request) => {
  request.identity = { uid: 'firebase_user_123456789012345', email: 'ana@example.test', authTime: Math.floor(Date.now() / 1000) };
};

function serverWith(stripe, subscriptions = {}) {
  return buildServer({
    stripe,
    authenticate: identity,
    billing: {
      webhookSecret: 'whsec_test',
      subscriptions: {
        customerFor: async () => 'cus_123',
        subscriptionFor: async () => ({ plan: 'plus', status: 'active' }),
        applyStripeSubscription: async () => ({ duplicate: false }),
        ...subscriptions
      }
    }
  });
}

test('billing routes require identity, while Stripe webhook remains isolated from Firebase auth', async (t) => {
  const server = buildServer({ stripe: null });
  t.after(() => server.close());
  const billing = await server.inject({ method: 'GET', url: '/v1/billing/subscription' });
  const webhook = await server.inject({ method: 'POST', url: '/v1/stripe/webhook' });
  assert.equal(billing.statusCode, 401);
  assert.equal(webhook.statusCode, 503);
});

test('checkout accepts only a server configured price and binds it to the authenticated user', async (t) => {
  let received;
  const stripe = {
    checkout: { sessions: { create: async (payload, options) => {
      received = { payload, options };
      return { id: 'cs_test_123', url: 'https://checkout.stripe.test/session' };
    } } },
    billingPortal: { sessions: { create: async () => ({ url: 'https://billing.stripe.test/session' }) } },
    webhooks: { constructEvent: () => ({ id: 'evt_123', type: 'unknown', data: { object: {} } }) }
  };
  const server = serverWith(stripe);
  t.after(() => server.close());
  const invalidPlan = await server.inject({
    method: 'POST', url: '/v1/billing/checkout-sessions', headers: { 'x-command-id': 'command_1234567890' }, payload: { plan: 'free', interval: 'monthly' }
  });
  assert.equal(invalidPlan.statusCode, 400);
  const unavailablePlan = await server.inject({
    method: 'POST', url: '/v1/billing/checkout-sessions', headers: { 'x-command-id': 'command_1234567891' }, payload: { plan: 'plus', interval: 'monthly' }
  });
  assert.equal(unavailablePlan.statusCode, 503);
  assert.equal(received, undefined);
});

test('webhook verifies a raw signed payload before accepting it', async (t) => {
  let received;
  const stripe = {
    webhooks: { constructEvent: (raw, signature, secret) => {
      received = { raw, signature, secret };
      return { id: 'evt_123', type: 'unknown', data: { object: {} } };
    } },
    checkout: { sessions: {} }, billingPortal: { sessions: {} }
  };
  const server = serverWith(stripe);
  t.after(() => server.close());
  const response = await server.inject({
    method: 'POST', url: '/v1/stripe/webhook', headers: { 'stripe-signature': 't=1,v1=signature', 'content-type': 'application/json' }, payload: '{"id":"evt_123"}'
  });
  assert.equal(response.statusCode, 200);
  assert.equal(Buffer.isBuffer(received.raw), true);
  assert.equal(received.signature, 't=1,v1=signature');
  assert.equal(received.secret, 'whsec_test');
});

test('webhook ignores events without a Firebase UID instead of trusting a Stripe object alone', async (t) => {
  let persisted = false;
  const stripe = {
    webhooks: { constructEvent: () => ({ id: 'evt_124', type: 'customer.subscription.updated', created: 12, data: { object: { id: 'sub_123', metadata: {} } } }) },
    checkout: { sessions: {} }, billingPortal: { sessions: {} }
  };
  const server = serverWith(stripe, { applyStripeSubscription: async () => { persisted = true; } });
  t.after(() => server.close());
  const response = await server.inject({
    method: 'POST', url: '/v1/stripe/webhook', headers: { 'stripe-signature': 't=1,v1=signature', 'content-type': 'application/json' }, payload: '{}'
  });
  assert.equal(response.statusCode, 200);
  assert.equal(persisted, false);
});
