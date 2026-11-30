import { configuredPrice, config, planForPrice } from '../lib/config.js';
import { customerFor, subscriptionFor, applyStripeSubscription } from '../lib/subscriptions.js';

const commandIdPattern = /^[a-zA-Z0-9_-]{16,128}$/;
const plans = new Set(['plus', 'pro']);
const intervals = new Set(['monthly', 'yearly']);

function problem(reply, status, code, message) {
  return reply.code(status).send({ error: { code, message } });
}

async function requireCommandId(request, reply) {
  const value = request.headers['x-command-id'];
  if (typeof value !== 'string' || !commandIdPattern.test(value)) {
    return problem(reply, 400, 'VALIDATION_ERROR', 'Identificador de operação inválido.');
  }
  request.commandId = value;
}

function planRequest(request, reply) {
  const { plan, interval } = request.body || {};
  if (!plans.has(plan) || !intervals.has(interval)) {
    problem(reply, 400, 'VALIDATION_ERROR', 'Plano ou período inválido.');
    return null;
  }
  const price = configuredPrice(plan, interval);
  if (!price) {
    problem(reply, 503, 'BILLING_UNAVAILABLE', 'Este plano ainda não está disponível.');
    return null;
  }
  return { plan, interval, price };
}

function url(path) {
  return new URL(path, config.appUrl).toString();
}

function subscriptionPayload(stripeSubscription, eventType) {
  const priceId = stripeSubscription.items?.data?.[0]?.price?.id || null;
  const mappedPlan = priceId ? planForPrice(priceId) : null;
  return {
    eventType,
    data: {
      plan: mappedPlan?.plan || 'free',
      status: stripeSubscription.status || 'incomplete',
      stripeCustomerId: String(stripeSubscription.customer || ''),
      stripeSubscriptionId: stripeSubscription.id,
      stripePriceId: priceId,
      currentPeriodEnd: stripeSubscription.current_period_end ? new Date(stripeSubscription.current_period_end * 1000).toISOString() : null,
      cancelAtPeriodEnd: Boolean(stripeSubscription.cancel_at_period_end),
      source: 'stripe'
    }
  };
}

async function latestSubscription(stripe, object) {
  const id = typeof object === 'string' ? object : object?.id;
  return id ? stripe.subscriptions.retrieve(id) : null;
}

async function applyEvent(stripe, event, persist = applyStripeSubscription) {
  const object = event.data.object;
  let subscription = null;
  let uid = null;

  if (event.type.startsWith('customer.subscription.')) {
    subscription = object;
    uid = subscription.metadata?.poupafy_uid || null;
  } else if (event.type === 'checkout.session.completed' || event.type === 'checkout.session.async_payment_succeeded') {
    uid = object.client_reference_id || object.metadata?.poupafy_uid || null;
    subscription = await latestSubscription(stripe, object.subscription);
  } else if (event.type === 'invoice.paid' || event.type === 'invoice.payment_failed') {
    subscription = await latestSubscription(stripe, object.subscription);
    uid = subscription?.metadata?.poupafy_uid || null;
  }

  if (!subscription || !uid || !/^[a-zA-Z0-9_-]{20,128}$/.test(uid)) return { ignored: true };
  return persist({
    eventId: event.id,
    eventCreated: Number(event.created || 0),
    uid,
    subscription: subscriptionPayload(subscription, event.type)
  });
}

export async function billingRoutes(app, {
  stripe,
  webhookSecret = config.stripeWebhookSecret,
  subscriptions = { customerFor, subscriptionFor, applyStripeSubscription }
}) {
  app.get('/v1/billing/subscription', async (request) => ({ data: await subscriptions.subscriptionFor(request.identity.uid) }));

  app.post('/v1/billing/checkout-sessions', {
    preHandler: requireCommandId,
    config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
    schema: {
      body: {
        type: 'object', required: ['plan', 'interval'], additionalProperties: false,
        properties: { plan: { type: 'string' }, interval: { type: 'string' } }
      }
    }
  }, async (request, reply) => {
    const choice = planRequest(request, reply);
    if (!choice) return;
    if (!stripe) return problem(reply, 503, 'BILLING_UNAVAILABLE', 'Cobrança indisponível no momento.');

    const customer = await subscriptions.customerFor(request.identity.uid);
    const session = await stripe.checkout.sessions.create({
      mode: 'subscription',
      line_items: [{ price: choice.price, quantity: 1 }],
      ...(customer ? { customer } : { customer_email: request.identity.email || undefined }),
      client_reference_id: request.identity.uid,
      metadata: { poupaFy_uid: request.identity.uid, requested_plan: choice.plan },
      subscription_data: { metadata: { poupaFy_uid: request.identity.uid } },
      success_url: url('/assinatura?checkout=success&session_id={CHECKOUT_SESSION_ID}'),
      cancel_url: url('/assinatura?checkout=cancel'),
      allow_promotion_codes: false
    }, { idempotencyKey: `checkout:${request.identity.uid}:${request.commandId}` });
    return reply.code(201).send({ data: { id: session.id, url: session.url } });
  });

  app.post('/v1/billing/portal-sessions', {
    preHandler: requireCommandId,
    config: { rateLimit: { max: 10, timeWindow: '1 minute' } }
  }, async (request, reply) => {
    if (!stripe) return problem(reply, 503, 'BILLING_UNAVAILABLE', 'Cobrança indisponível no momento.');
    const customer = await subscriptions.customerFor(request.identity.uid);
    if (!customer) return problem(reply, 409, 'NO_BILLING_ACCOUNT', 'Você ainda não possui uma assinatura para gerenciar.');
    const portal = await stripe.billingPortal.sessions.create({ customer, return_url: url('/assinatura') }, {
      idempotencyKey: `portal:${request.identity.uid}:${request.commandId}`
    });
    return reply.code(201).send({ data: { url: portal.url } });
  });

  app.post('/v1/stripe/webhook', {
    config: { rawBody: true, rateLimit: { max: 1000, timeWindow: '1 minute' } }
  }, async (request, reply) => {
    if (!stripe || !webhookSecret) return problem(reply, 503, 'BILLING_UNAVAILABLE', 'Cobrança indisponível.');
    const signature = request.headers['stripe-signature'];
    if (typeof signature !== 'string' || !request.rawBody) return problem(reply, 400, 'INVALID_WEBHOOK', 'Assinatura ausente.');
    let event;
    try {
      event = stripe.webhooks.constructEvent(request.rawBody, signature, webhookSecret);
    } catch {
      return problem(reply, 400, 'INVALID_WEBHOOK', 'Assinatura inválida.');
    }
    try {
      const result = await applyEvent(stripe, event, subscriptions.applyStripeSubscription);
      request.log.info({ eventId: event.id, eventType: event.type, result }, 'Stripe webhook processed');
      return reply.send({ received: true });
    } catch (error) {
      request.log.error({ err: error, eventId: event.id, eventType: event.type }, 'Stripe webhook processing failed');
      return problem(reply, 500, 'WEBHOOK_PROCESSING_FAILED', 'Não foi possível processar o evento.');
    }
  });
}
