import { EntitlementService } from './entitlement.service.js';
import { LIMITS } from './limits.js';

const NOW = Date.UTC(2026, 11, 11);
const DAY = 86_400_000;

function serviceWith(sub: Record<string, unknown> | null) {
  const firebase = {
    db: () => ({
      collection: (name: string) => {
        expect(name).toBe('subscriptions');
        return { doc: () => ({ get: async () => ({ exists: sub !== null, data: () => sub }) }) };
      },
    }),
  } as any;
  const svc = new EntitlementService(firebase);
  svc.now = () => NOW;
  return svc;
}

describe('EntitlementService', () => {
  it('is free without a subscription document', async () => {
    expect(await serviceWith(null).getPlan('u1')).toBe('free');
  });
  it('is premium when active and the period is in the future', async () => {
    expect(await serviceWith({ status: 'active', currentPeriodEnd: NOW + DAY }).getPlan('u1')).toBe('premium');
  });
  it('is premium while trialing', async () => {
    expect(await serviceWith({ status: 'trialing', currentPeriodEnd: NOW + DAY }).getPlan('u1')).toBe('premium');
  });
  it('is free when active but the period has ended', async () => {
    expect(await serviceWith({ status: 'active', currentPeriodEnd: NOW - DAY }).getPlan('u1')).toBe('free');
  });
  it('is free when canceled', async () => {
    expect(await serviceWith({ status: 'canceled', currentPeriodEnd: NOW + DAY }).getPlan('u1')).toBe('free');
  });
  it('stays premium with cancelAtPeriodEnd until the period ends', async () => {
    const sub = { status: 'active', cancelAtPeriodEnd: true, currentPeriodEnd: NOW + DAY };
    expect(await serviceWith(sub).getPlan('u1')).toBe('premium');
  });
  it('returns the matching limits', async () => {
    expect(await serviceWith(null).limitsFor('u1')).toEqual(LIMITS.free);
    expect(LIMITS.free).toEqual({ maxActiveAccounts: 2, historyMonths: 12, csv: false });
    expect(LIMITS.premium).toEqual({ maxActiveAccounts: null, historyMonths: null, csv: true });
  });
});
