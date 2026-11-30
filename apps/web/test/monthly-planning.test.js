import assert from 'node:assert/strict';
import test from 'node:test';
import { monthlyPlanning } from '../src/lib/monthly-planning.js';

test('suggests next-month budgets from the current pace and monthly goal contributions', () => {
  const plan = monthlyPlanning({
    referenceDate: '2026-08-10',
    budgets: [{ id: 'budget_food', name: 'Alimentação', month: '2026-08', categoryId: 'category_food', limitCents: 50000 }],
    transactions: [{ direction: 'expense', categoryId: 'category_food', occurredOn: '2026-08-09', amountCents: 20000 }],
    goals: [{ id: 'goal_trip', name: 'Viagem', targetCents: 120000, savedCents: 30000, targetDate: '2026-11-08' }]
  });

  assert.deepEqual(plan.budgetSuggestions, [{
    id: 'budget_food', name: 'Alimentação', categoryId: 'category_food', currentLimitCents: 50000,
    projectedCents: 60000, suggestedLimitCents: 60000, month: '2026-09', alreadyPlanned: false
  }]);
  assert.deepEqual(plan.goalSuggestions, [{
    id: 'goal_trip', name: 'Viagem', targetDate: '2026-11-08', remainingCents: 90000, months: 3, monthlyContributionCents: 30000
  }]);
});

test('does not duplicate a budget already planned for the next month', () => {
  const plan = monthlyPlanning({
    referenceDate: '2026-08-10',
    transactions: [{ direction: 'expense', categoryId: 'category_food', occurredOn: '2026-08-09', amountCents: 20000 }],
    goals: [],
    budgets: [
      { id: 'budget_food', name: 'Alimentação', month: '2026-08', categoryId: 'category_food', limitCents: 50000 },
      { id: 'budget_food_next', name: 'Alimentação', month: '2026-09', categoryId: 'category_food', limitCents: 50000 }
    ]
  });

  assert.deepEqual(plan.budgetSuggestions, []);
});
