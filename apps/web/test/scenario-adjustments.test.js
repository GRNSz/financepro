import assert from 'node:assert/strict';
import test from 'node:test';
import { updateScenarioAdjustment } from '../src/lib/scenario-adjustments.js';

test('updates only the selected temporary scenario', () => {
  const original = [
    { id: 'scenario_income', description: 'Freelance', type: 'income', amountCents: 20000 },
    { id: 'scenario_expense', description: 'Delivery', type: 'expense', amountCents: 5000 }
  ];

  assert.deepEqual(updateScenarioAdjustment(original, 'scenario_expense', {
    description: 'Academia', type: 'expense', amountCents: 9000
  }), [
    original[0],
    { id: 'scenario_expense', description: 'Academia', type: 'expense', amountCents: 9000 }
  ]);
});
