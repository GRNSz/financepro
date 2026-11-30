import { cardInvoiceSnapshots } from './card-invoices.js';

export const DUE_ALERT_WINDOW_DAYS = 7;

function dateForDay(referenceDate, day) {
  const reference = new Date(`${referenceDate}T12:00:00Z`);
  const lastDay = new Date(Date.UTC(reference.getUTCFullYear(), reference.getUTCMonth() + 1, 0)).getUTCDate();
  return new Date(Date.UTC(reference.getUTCFullYear(), reference.getUTCMonth(), Math.min(day, lastDay))).toISOString().slice(0, 10);
}

function nextMonthDate(referenceDate, day) {
  const nextMonth = new Date(`${referenceDate}T12:00:00Z`);
  nextMonth.setUTCMonth(nextMonth.getUTCMonth() + 1, 1);
  return dateForDay(nextMonth.toISOString().slice(0, 10), day);
}

function daysUntil(referenceDate, dueOn) {
  return Math.round((new Date(`${dueOn}T12:00:00Z`) - new Date(`${referenceDate}T12:00:00Z`)) / 86400000);
}

function dueTone(daysAway) {
  return daysAway < 0 ? 'danger' : 'warning';
}

export function debtDueOn(debt, referenceDate) {
  const currentMonthDueOn = dateForDay(referenceDate, debt.dueDay);
  return currentMonthDueOn >= referenceDate ? currentMonthDueOn : nextMonthDate(referenceDate, debt.dueDay);
}

export function dueAlerts({ cards, debts, recurring, transactions, referenceDate, windowDays = DUE_ALERT_WINDOW_DAYS }) {
  const cardAlerts = cardInvoiceSnapshots(cards, transactions, referenceDate)
    .filter((card) => card.invoiceCents > 0)
    .map((card) => ({ id: `card_${card.id}`, page: 'cards', kind: 'Fatura do cartão', title: card.name, dueOn: card.dueOn, amountCents: card.invoiceCents }));
  const debtAlerts = debts.filter((debt) => debt.balanceCents > 0)
    .map((debt) => ({ id: `debt_${debt.id}`, page: 'debts', kind: 'Dívida', title: debt.name, dueOn: debtDueOn(debt, referenceDate), amountCents: debt.balanceCents }));
  const recurringAlerts = recurring.filter((item) => item.active && item.nextOccurrenceOn)
    .map((item) => ({ id: `recurring_${item.id}`, page: 'recurring', kind: item.direction === 'income' ? 'Entrada recorrente' : 'Despesa recorrente', title: item.description, dueOn: item.nextOccurrenceOn, amountCents: item.amountCents }));

  return [...cardAlerts, ...debtAlerts, ...recurringAlerts]
    .map((item) => ({ ...item, daysAway: daysUntil(referenceDate, item.dueOn) }))
    .filter((item) => item.daysAway <= windowDays)
    .map((item) => ({ ...item, tone: dueTone(item.daysAway) }))
    .sort((first, second) => first.daysAway - second.daysAway || first.dueOn.localeCompare(second.dueOn) || first.title.localeCompare(second.title, 'pt-BR'));
}
