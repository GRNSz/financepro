export interface Limits {
  maxActiveAccounts: number | null;
  historyMonths: number | null;
  csv: boolean;
}

export type Plan = 'free' | 'premium';

export const LIMITS: Record<Plan, Limits> = {
  free: { maxActiveAccounts: 2, historyMonths: 12, csv: false },
  premium: { maxActiveAccounts: null, historyMonths: null, csv: true },
};
