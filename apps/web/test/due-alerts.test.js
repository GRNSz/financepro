import assert from 'node:assert/strict';
import test from 'node:test';
import { debtDueOn, dueAlerts } from '../src/lib/due-alerts.js';

test('moves a debt due date to the following month after its day has passed', () => {
  assert.equal(debtDueOn({ dueDay: 5 }, '2026-08-12'), '2026-09-05');
  assert.equal(debtDueOn({ dueDay: 31 }, '2026-02-01'), '2026-02-28');
});

test('returns card, debt, and active recurring alerts within the warning window', () => {
  const alerts = dueAlerts({
    referenceDate: '2026-08-05',
    cards: [{ id: 'card_main', name: 'Cartão principal', closingDay: 5, dueDay: 10, limitCents: 100000 }],
    transactions: [{ cardId: 'card_main', direction: 'expense', occurredOn: '2026-08-02', amountCents: 25000 }],
    debts: [{ id: 'debt_rent', name: 'Aluguel', dueDay: 8, balanceCents: 180000 }],
    recurring: [
      { id: 'recurring_phone', description: 'Internet', direction: 'expense', active: true, nextOccurrenceOn: '2026-08-06', amountCents: 9900 },
      { id: 'recurring_old', description: 'Inativa', direction: 'expense', active: false, nextOccurrenceOn: '2026-08-06', amountCents: 9900 }
    ]
  });

  assert.deepEqual(alerts.map((alert) => [alert.kind, alert.dueOn, alert.daysAway, alert.tone]), [
    ['Despesa recorrente', '2026-08-06', 1, 'warning'],
    ['Dívida', '2026-08-08', 3, 'warning'],
    ['Fatura do cartão', '2026-08-10', 5, 'warning']
  ]);
});

test('keeps overdue alerts visible and excludes items beyond the window', () => {
  const alerts = dueAlerts({
    referenceDate: '2026-08-12', cards: [], transactions: [], debts: [],
    recurring: [
      { id: 'recurring_late', description: 'Condomínio', direction: 'expense', active: true, nextOccurrenceOn: '2026-08-10', amountCents: 55000 },
      { id: 'recurring_later', description: 'Streaming', direction: 'expense', active: true, nextOccurrenceOn: '2026-08-20', amountCents: 3000 }
    ]
  });

  assert.deepEqual(alerts.map((alert) => [alert.title, alert.tone]), [['Condomínio', 'danger']]);
});
