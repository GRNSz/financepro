import { accountBalances } from './account-balances.js';
import { cardInvoiceSnapshots } from './card-invoices.js';
import { debtDueOn } from './due-alerts.js';

function monthRange(referenceDate, count) {
  const [year, month] = referenceDate.slice(0, 7).split('-').map(Number);
  return Array.from({ length: count }, (_, index) => new Date(Date.UTC(year, month - 1 + index, 1)).toISOString().slice(0, 7));
}

function dateForMonth(month, day) {
  const [year, monthNumber] = month.split('-').map(Number);
  const lastDay = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  return new Date(Date.UTC(year, monthNumber - 1, Math.min(day, lastDay))).toISOString().slice(0, 10);
}

function followingOccurrence(occurrence, day) {
  const [year, month] = occurrence.slice(0, 7).split('-').map(Number);
  return dateForMonth(new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 7), day);
}

function nextOccurrence(item, referenceDate) {
  let occurrence = item.nextOccurrenceOn || dateForMonth(referenceDate.slice(0, 7), item.dayOfMonth);
  while (occurrence < referenceDate) occurrence = followingOccurrence(occurrence, item.dayOfMonth);
  return occurrence;
}

function addToMonth(totals, date, amountCents) {
  const month = date.slice(0, 7);
  totals.set(month, (totals.get(month) || 0) + amountCents);
}

function recurringTotals(recurring, referenceDate, lastMonth) {
  const income = new Map();
  const expense = new Map();
  recurring.filter((item) => item.active).forEach((item) => {
    let occurrence = nextOccurrence(item, referenceDate);
    const endDate = dateForMonth(lastMonth, 31);
    while (occurrence <= endDate) {
      addToMonth(item.direction === 'income' ? income : expense, occurrence, item.amountCents);
      occurrence = followingOccurrence(occurrence, item.dayOfMonth);
    }
  });
  return { income, expense };
}

function scenarioTotals(adjustments) {
  return adjustments.reduce((totals, adjustment) => ({
    incomeCents: totals.incomeCents + (adjustment.type === 'income' ? adjustment.amountCents : 0),
    expenseCents: totals.expenseCents + (adjustment.type === 'expense' ? adjustment.amountCents : 0)
  }), { incomeCents: 0, expenseCents: 0 });
}

export function cashFlowForecast({ accounts, cards, debts, recurring, transactions, referenceDate, months = 3, scenarioAdjustments = [] }) {
  const monthKeys = monthRange(referenceDate, months);
  const { income, expense } = recurringTotals(recurring, referenceDate, monthKeys.at(-1));
  const scenario = scenarioTotals(scenarioAdjustments.filter((adjustment) => ['income', 'expense'].includes(adjustment.type) && Number.isSafeInteger(adjustment.amountCents) && adjustment.amountCents > 0));
  const cardsByMonth = new Map();
  cardInvoiceSnapshots(cards, transactions, referenceDate).filter((card) => card.invoiceCents > 0)
    .forEach((card) => addToMonth(cardsByMonth, card.dueOn, card.invoiceCents));
  const debtsByMonth = new Map();
  debts.filter((debt) => debt.balanceCents > 0)
    .forEach((debt) => addToMonth(debtsByMonth, debtDueOn(debt, referenceDate), debt.balanceCents));

  let openingBalanceCents = [...accountBalances(accounts, transactions).values()].reduce((total, amountCents) => total + amountCents, 0);
  return monthKeys.map((month) => {
    const recurringIncomeCents = income.get(month) || 0;
    const scenarioIncomeCents = scenario.incomeCents;
    const scenarioExpenseCents = scenario.expenseCents;
    const incomeCents = recurringIncomeCents + scenarioIncomeCents;
    const recurringExpenseCents = expense.get(month) || 0;
    const cardPaymentCents = cardsByMonth.get(month) || 0;
    const debtPaymentCents = debtsByMonth.get(month) || 0;
    const committedExpenseCents = recurringExpenseCents + cardPaymentCents + debtPaymentCents + scenarioExpenseCents;
    const closingBalanceCents = openingBalanceCents + incomeCents - committedExpenseCents;
    const forecast = { month, openingBalanceCents, incomeCents, recurringIncomeCents, scenarioIncomeCents, scenarioExpenseCents, recurringExpenseCents, cardPaymentCents, debtPaymentCents, committedExpenseCents, closingBalanceCents };
    openingBalanceCents = closingBalanceCents;
    return forecast;
  });
}
