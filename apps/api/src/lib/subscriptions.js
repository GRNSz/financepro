import { PLAN_LIMITS } from '@poupafy/contracts';
import { db, FieldValue } from './firebase.js';

const ENTITLED_STATUSES = new Set(['active', 'trialing']);

export function entitlementFrom(subscription = {}) {
  const status = subscription.status || 'active';
  const plan = subscription.plan || 'free';
  return ENTITLED_STATUSES.has(status) && PLAN_LIMITS[plan] ? plan : 'free';
}

export function subscriptionView(subscription = {}) {
  return {
    plan: entitlementFrom(subscription),
    status: subscription.status || 'active',
    currentPeriodEnd: subscription.currentPeriodEnd || null,
    cancelAtPeriodEnd: Boolean(subscription.cancelAtPeriodEnd)
  };
}

export async function subscriptionFor(uid) {
  const snapshot = await db.collection('subscriptions').doc(uid).get();
  return subscriptionView(snapshot.exists ? snapshot.data() : {});
}

export async function customerFor(uid) {
  const snapshot = await db.collection('subscriptions').doc(uid).get();
  return snapshot.exists ? snapshot.data().stripeCustomerId || null : null;
}

export async function applyStripeSubscription({ eventId, eventCreated, uid, subscription }) {
  const eventRef = db.collection('stripe_events').doc(eventId);
  const subscriptionRef = db.collection('subscriptions').doc(uid);
  return db.runTransaction(async (transaction) => {
    const event = await transaction.get(eventRef);
    if (event.exists) return { duplicate: true };

    const current = await transaction.get(subscriptionRef);
    const currentCreated = current.exists ? Number(current.data().lastStripeEventCreatedAt || 0) : 0;
    transaction.create(eventRef, {
      type: subscription.eventType,
      receivedAt: FieldValue.serverTimestamp(),
      eventCreated,
      uid
    });
    if (eventCreated < currentCreated) return { duplicate: false, stale: true };

    transaction.set(subscriptionRef, {
      ...subscription.data,
      uid,
      lastStripeEventCreatedAt: eventCreated,
      updatedAt: FieldValue.serverTimestamp()
    }, { merge: true });
    return { duplicate: false, stale: false };
  });
}
