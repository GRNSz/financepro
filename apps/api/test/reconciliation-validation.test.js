import test from 'node:test';
import assert from 'node:assert/strict';
import { validResourceData } from '../src/lib/validation.js';

test('stores only consistent account or card reconciliation snapshots', () => {
  const reconciliation = {
    targetType: 'account', targetId: 'account_12345678', referenceDate: '2026-08-12',
    statementBalanceCents: 101000, calculatedBalanceCents: 100000, differenceCents: 1000, notes: 'Tarifa pendente de registrar'
  };

  assert.equal(validResourceData('reconciliations', reconciliation), true);
  assert.equal(validResourceData('reconciliations', { ...reconciliation, differenceCents: 0 }), false);
  assert.equal(validResourceData('reconciliations', { ...reconciliation, targetType: 'debt' }), false);
});
