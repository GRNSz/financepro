import assert from 'node:assert/strict';
import test from 'node:test';
import { scenarioConversionPayload } from '../src/lib/scenario-conversion.js';

const scenario = { id: 'scenario_1', description: 'Freelance mensal', type: 'income', amountCents: 125000 };

test('builds a one-time transaction without retaining scenario-only fields', () => {
  assert.deepEqual(scenarioConversionPayload(scenario, 'transaction', {
    accountId: 'account_main', categoryId: 'category_income', occurredOn: '2026-08-12', dayOfMonth: 12
  }), {
    description: 'Freelance mensal', amountCents: 125000, direction: 'income', accountId: 'account_main',
    categoryId: 'category_income', occurredOn: '2026-08-12'
  });
});

test('builds an active recurring record starting on the confirmed date', () => {
  assert.deepEqual(scenarioConversionPayload({ ...scenario, type: 'expense' }, 'recurring', {
    accountId: 'account_main', categoryId: '', occurredOn: '2026-08-12', dayOfMonth: 18
  }), {
    description: 'Freelance mensal', amountCents: 125000, direction: 'expense', accountId: 'account_main',
    dayOfMonth: 18, startsOn: '2026-08-12', active: true
  });
});
