import assert from 'node:assert/strict';
import test from 'node:test';
import { weeklyReview } from '../src/lib/weekly-review.js';

test('summarizes seven days, preserves postponed items, and exposes active priorities', () => {
  const review = weeklyReview({
    referenceDate: '2026-08-12',
    transactions: [
      { direction: 'income', occurredOn: '2026-08-06', amountCents: 100000 },
      { direction: 'expense', occurredOn: '2026-08-10', amountCents: 35000 },
      { direction: 'expense', occurredOn: '2026-08-05', amountCents: 99999 },
      { direction: 'expense', occurredOn: '2026-08-11', amountCents: 12000, payment: { type: 'debt' } }
    ],
    insightEvents: [{ id: 'later', status: 'postponed' }, { id: 'seen', status: 'seen' }],
    insights: [{ id: 'budget' }, { id: 'due' }]
  });

  assert.deepEqual(review, {
    startsOn: '2026-08-06', endsOn: '2026-08-12', incomeCents: 100000, expenseCents: 35000,
    balanceCents: 65000, transactionCount: 2, postponed: [{ id: 'later', status: 'postponed' }], priorities: [{ id: 'budget' }, { id: 'due' }]
  });
});
