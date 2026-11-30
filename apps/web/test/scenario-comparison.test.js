import assert from 'node:assert/strict';
import test from 'node:test';
import { scenarioForecastComparison } from '../src/lib/scenario-comparison.js';

test('compares saved scenario balances against the active projection by month', () => {
  assert.deepEqual(scenarioForecastComparison([
    { month: '2026-08', closingBalanceCents: 10000 },
    { month: '2026-09', closingBalanceCents: 15000 }
  ], [
    { month: '2026-08', closingBalanceCents: 18000 },
    { month: '2026-09', closingBalanceCents: 31000 }
  ]), [
    { month: '2026-08', activeClosingBalanceCents: 10000, savedClosingBalanceCents: 18000, closingBalanceDeltaCents: 8000 },
    { month: '2026-09', activeClosingBalanceCents: 15000, savedClosingBalanceCents: 31000, closingBalanceDeltaCents: 16000 }
  ]);
});
