import assert from 'node:assert/strict';
import test from 'node:test';
import { budgetSnapshots } from '../src/lib/budget-metrics.js';

const budgets = [{ id: 'budget_food', month: '2026-08', categoryId: 'category_food', limitCents: 10000 }];

test('calculates only expense transactions from the matching category and month', () => {
  const [snapshot] = budgetSnapshots(budgets, [
    { direction: 'expense', occurredOn: '2026-08-02', categoryId: 'category_food', amountCents: 6500 },
    { direction: 'expense', occurredOn: '2026-07-31', categoryId: 'category_food', amountCents: 2000 },
    { direction: 'income', occurredOn: '2026-08-05', categoryId: 'category_food', amountCents: 1000 },
    { direction: 'expense', occurredOn: '2026-08-05', categoryId: 'category_transport', amountCents: 3000 }
  ]);

  assert.deepEqual({ spentCents: snapshot.spentCents, availableCents: snapshot.availableCents, tone: snapshot.tone }, {
    spentCents: 6500, availableCents: 3500, tone: 'calm'
  });
});

test('warns at 80 percent of the monthly limit', () => {
  const [snapshot] = budgetSnapshots(budgets, [{ direction: 'expense', occurredOn: '2026-08-10', categoryId: 'category_food', amountCents: 8000 }]);

  assert.deepEqual({ percentage: snapshot.percentage, tone: snapshot.tone }, { percentage: 80, tone: 'warning' });
});

test('marks the budget as danger when expenses exceed the limit', () => {
  const [snapshot] = budgetSnapshots(budgets, [{ direction: 'expense', occurredOn: '2026-08-10', categoryId: 'category_food', amountCents: 11250 }]);

  assert.deepEqual({ overageCents: snapshot.overageCents, tone: snapshot.tone }, { overageCents: 1250, tone: 'danger' });
});
