import assert from 'node:assert/strict';
import test from 'node:test';
import { financialInsights } from '../src/lib/financial-insights.js';

test('prioritizes over-budget, negative forecast, and due-date actions', () => {
  const insights = financialInsights({
    referenceDate: '2026-08-12',
    accounts: [{ id: 'account_main', openingBalanceCents: 10000 }],
    budgets: [{ id: 'budget_food', name: 'Alimentação', month: '2026-08', categoryId: 'category_food', limitCents: 5000 }],
    transactions: [{ id: 'txn_food', direction: 'expense', categoryId: 'category_food', occurredOn: '2026-08-10', amountCents: 7000 }],
    cards: [], debts: [{ id: 'debt_main', name: 'Empréstimo', dueDay: 14, balanceCents: 20000 }], recurring: []
  });

  assert.deepEqual(insights.map((item) => [item.kind, item.tone, item.page]), [
    ['budget', 'danger', 'budgets'],
    ['forecast', 'danger', 'reports'],
    ['due', 'warning', 'debts']
  ]);
});

test('returns no action when the financial picture has no immediate risk', () => {
  assert.deepEqual(financialInsights({
    referenceDate: '2026-08-12', accounts: [], budgets: [], cards: [], debts: [], recurring: [], transactions: []
  }), []);
});
