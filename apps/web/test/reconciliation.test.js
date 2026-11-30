import assert from 'node:assert/strict';
import test from 'node:test';
import { reconciliationHistory, reconciliationStatus } from '../src/lib/reconciliation.js';

test('marks matching statement balances and exposes any divergence', () => {
  assert.deepEqual(reconciliationStatus(150000, 150000), { differenceCents: 0, tone: 'matched' });
  assert.deepEqual(reconciliationStatus(148500, 150000), { differenceCents: -1500, tone: 'divergent' });
});

test('keeps the reconciliation history scoped to the selected account or card', () => {
  const history = reconciliationHistory([
    { id: 'first', targetType: 'account', targetId: 'account_main', referenceDate: '2026-08-01', revision: 1 },
    { id: 'latest', targetType: 'account', targetId: 'account_main', referenceDate: '2026-08-10', revision: 1 },
    { id: 'card', targetType: 'card', targetId: 'card_main', referenceDate: '2026-08-11', revision: 1 }
  ], 'account', 'account_main');

  assert.deepEqual(history.map((item) => item.id), ['latest', 'first']);
});
