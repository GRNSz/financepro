import assert from 'node:assert/strict';
import test from 'node:test';
import { incomeExpenseEvolution, monthlyReport } from '../src/lib/report-metrics.js';

const categories = [
  { id: 'category_food', name: 'Alimentação' },
  { id: 'category_transport', name: 'Transporte' }
];

const transactions = [
  { direction: 'income', occurredOn: '2026-08-02', amountCents: 500000 },
  { direction: 'expense', occurredOn: '2026-08-05', amountCents: 12000, categoryId: 'category_food' },
  { direction: 'expense', occurredOn: '2026-08-09', amountCents: 8000, categoryId: 'category_transport' },
  { direction: 'transfer', occurredOn: '2026-08-10', amountCents: 40000 },
  { direction: 'expense', occurredOn: '2026-07-30', amountCents: 2500, categoryId: 'category_food' }
];

test('summarizes the selected month by income, expense, balance, and category', () => {
  const report = monthlyReport(transactions, categories, '2026-08');

  assert.deepEqual(report, {
    incomeCents: 500000,
    expenseCents: 20000,
    balanceCents: 480000,
    categories: [
      { categoryId: 'category_food', name: 'Alimentação', amountCents: 12000, percentage: 60 },
      { categoryId: 'category_transport', name: 'Transporte', amountCents: 8000, percentage: 40 }
    ]
  });
});

test('keeps uncategorized expenses visible and ignores transfers', () => {
  const report = monthlyReport([...transactions, { direction: 'expense', occurredOn: '2026-08-11', amountCents: 5000 }], categories, '2026-08');

  assert.deepEqual(report.categories.at(-1), { categoryId: '', name: 'Sem categoria', amountCents: 5000, percentage: 20 });
  assert.equal(report.expenseCents, 25000);
});

test('builds a six-month income and expense evolution ending in the selected month', () => {
  const evolution = incomeExpenseEvolution(transactions, '2026-08');

  assert.deepEqual(evolution.map((item) => [item.month, item.incomeCents, item.expenseCents]), [
    ['2026-03', 0, 0],
    ['2026-04', 0, 0],
    ['2026-05', 0, 0],
    ['2026-06', 0, 0],
    ['2026-07', 0, 2500],
    ['2026-08', 500000, 20000]
  ]);
});

test('does not count a card or debt settlement as a second expense', () => {
  const report = monthlyReport([...transactions, {
    direction: 'expense', occurredOn: '2026-08-12', amountCents: 12000, payment: { type: 'cardInvoice', cardId: 'card_main', dueOn: '2026-08-17' }
  }], categories, '2026-08');

  assert.equal(report.expenseCents, 20000);
  assert.equal(report.balanceCents, 480000);
});
