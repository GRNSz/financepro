import { subscriptionToRecord } from './webhook.service.js';

describe('subscriptionToRecord', () => {
  it('reads current_period_end from the subscription (legacy API) in ms', () => {
    const r = subscriptionToRecord({ status: 'active', current_period_end: 1_800_000_000, cancel_at_period_end: true, customer: 'cus_1', id: 'sub_1' } as any);
    expect(r).toEqual({
      status: 'active', currentPeriodEnd: 1_800_000_000_000, cancelAtPeriodEnd: true,
      stripeCustomerId: 'cus_1', stripeSubscriptionId: 'sub_1',
    });
  });
  it('falls back to the first item period end (newer API versions)', () => {
    const r = subscriptionToRecord({ status: 'trialing', items: { data: [{ current_period_end: 1_900_000_000 }] }, customer: { id: 'cus_2' }, id: 'sub_2' } as any);
    expect(r.currentPeriodEnd).toBe(1_900_000_000_000);
    expect(r.stripeCustomerId).toBe('cus_2');
    expect(r.cancelAtPeriodEnd).toBe(false);
  });
});
