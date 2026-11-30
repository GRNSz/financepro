import assert from 'node:assert/strict';
import test from 'node:test';
import { cardInvoiceCycle, cardInvoiceSnapshots } from '../src/lib/card-invoices.js';

const card = { id: 'card_main', closingDay: 10, dueDay: 17, limitCents: 100000 };

test('builds the open invoice cycle before and after the closing day', () => {
  assert.deepEqual(cardInvoiceCycle(card, '2026-08-05'), { startsOn: '2026-07-11', closesOn: '2026-08-10', dueOn: '2026-08-17' });
  assert.deepEqual(cardInvoiceCycle(card, '2026-08-11'), { startsOn: '2026-08-11', closesOn: '2026-09-10', dueOn: '2026-09-17' });
});

test('assigns the due date to the next month when it is before the closing day', () => {
  const cycle = cardInvoiceCycle({ ...card, closingDay: 25, dueDay: 5 }, '2026-08-15');

  assert.equal(cycle.dueOn, '2026-09-05');
});

test('sums only purchases that belong to the card and current invoice cycle', () => {
  const [snapshot] = cardInvoiceSnapshots([card], [
    { cardId: 'card_main', direction: 'expense', occurredOn: '2026-08-02', amountCents: 22000 },
    { cardId: 'card_main', direction: 'expense', occurredOn: '2026-08-11', amountCents: 18000 },
    { cardId: 'card_other', direction: 'expense', occurredOn: '2026-08-04', amountCents: 45000 },
    { cardId: 'card_main', direction: 'income', occurredOn: '2026-08-04', amountCents: 9000 }
  ], '2026-08-05');

  assert.deepEqual({ invoiceCents: snapshot.invoiceCents, purchaseCount: snapshot.purchaseCount, availableCents: snapshot.availableCents }, {
    invoiceCents: 22000, purchaseCount: 1, availableCents: 78000
  });
});

test('warns as the invoice approaches the card limit', () => {
  const [snapshot] = cardInvoiceSnapshots([card], [{ cardId: 'card_main', direction: 'expense', occurredOn: '2026-08-02', amountCents: 80000 }], '2026-08-05');

  assert.deepEqual({ percentage: snapshot.percentage, tone: snapshot.tone }, { percentage: 80, tone: 'warning' });
});

test('deducts partial payments from the matching invoice due date', () => {
  const [snapshot] = cardInvoiceSnapshots([card], [
    { cardId: 'card_main', direction: 'expense', occurredOn: '2026-08-02', amountCents: 22000 },
    { direction: 'expense', occurredOn: '2026-08-05', amountCents: 7000, payment: { type: 'cardInvoice', cardId: 'card_main', dueOn: '2026-08-17' } }
  ], '2026-08-05');

  assert.deepEqual({ chargedCents: snapshot.chargedCents, paidCents: snapshot.paidCents, invoiceCents: snapshot.invoiceCents }, {
    chargedCents: 22000, paidCents: 7000, invoiceCents: 15000
  });
});
