import assert from 'node:assert/strict';
import test from 'node:test';
import { cashFlowForecast } from '../src/lib/cash-flow-forecast.js';

test('projects recurring income, expenses, open invoices, and debt balances across months', () => {
  const forecast = cashFlowForecast({
    referenceDate: '2026-08-05', months: 2,
    accounts: [{ id: 'account_main', openingBalanceCents: 100000 }],
    transactions: [{ cardId: 'card_main', direction: 'expense', occurredOn: '2026-08-02', amountCents: 10000 }],
    cards: [{ id: 'card_main', closingDay: 5, dueDay: 10, limitCents: 100000 }],
    debts: [{ id: 'debt_main', dueDay: 8, balanceCents: 20000 }],
    recurring: [
      { id: 'salary', active: true, direction: 'income', amountCents: 50000, dayOfMonth: 6, nextOccurrenceOn: '2026-08-06' },
      { id: 'rent', active: true, direction: 'expense', amountCents: 40000, dayOfMonth: 7, nextOccurrenceOn: '2026-08-07' },
      { id: 'streaming', active: true, direction: 'expense', amountCents: 5000, dayOfMonth: 3, nextOccurrenceOn: '2026-09-03' }
    ]
  });

  assert.deepEqual(forecast.map((month) => ({
    month: month.month, opening: month.openingBalanceCents, income: month.incomeCents,
    committed: month.committedExpenseCents, closing: month.closingBalanceCents
  })), [
    { month: '2026-08', opening: 100000, income: 50000, committed: 70000, closing: 80000 },
    { month: '2026-09', opening: 80000, income: 50000, committed: 45000, closing: 85000 }
  ]);
});

test('does not project a recurring occurrence that has already passed', () => {
  const [month] = cashFlowForecast({
    referenceDate: '2026-08-12', months: 1, accounts: [], cards: [], debts: [], transactions: [],
    recurring: [{ id: 'rent', active: true, direction: 'expense', amountCents: 40000, dayOfMonth: 5, nextOccurrenceOn: '2026-08-05' }]
  });

  assert.equal(month.recurringExpenseCents, 0);
});

test('applies temporary monthly scenarios without changing the baseline commitments', () => {
  const forecast = cashFlowForecast({
    referenceDate: '2026-08-12', months: 2, accounts: [], cards: [], debts: [], transactions: [], recurring: [],
    scenarioAdjustments: [
      { type: 'income', amountCents: 10000 },
      { type: 'expense', amountCents: 3500 },
      { type: 'ignored', amountCents: 9999 }
    ]
  });

  assert.deepEqual(forecast.map((month) => [month.scenarioIncomeCents, month.scenarioExpenseCents, month.closingBalanceCents]), [
    [10000, 3500, 6500],
    [10000, 3500, 13000]
  ]);
});
