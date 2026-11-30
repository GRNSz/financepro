export const CARD_WARNING_PERCENTAGE = 80;

function dateForMonth(year, month, day) {
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month, Math.min(day, lastDay)));
}

function isoDate(date) {
  return date.toISOString().slice(0, 10);
}

function addDays(date, days) {
  return new Date(date.getTime() + days * 86400000);
}

function dateParts(value) {
  const [year, month, day] = value.split('-').map(Number);
  return { year, month: month - 1, day };
}

function dueDate(closingDate, closingDay, dueDay) {
  const month = closingDate.getUTCMonth() + (dueDay < closingDay ? 1 : 0);
  return dateForMonth(closingDate.getUTCFullYear(), month, dueDay);
}

export function cardInvoiceCycle(card, referenceDate) {
  const { year, month, day } = dateParts(referenceDate);
  const closingThisMonth = dateForMonth(year, month, card.closingDay);
  const reference = dateForMonth(year, month, day);
  const closesOn = reference <= closingThisMonth ? closingThisMonth : dateForMonth(year, month + 1, card.closingDay);
  const previousClosing = reference <= closingThisMonth ? dateForMonth(year, month - 1, card.closingDay) : closingThisMonth;
  return {
    startsOn: isoDate(addDays(previousClosing, 1)),
    closesOn: isoDate(closesOn),
    dueOn: isoDate(dueDate(closesOn, card.closingDay, card.dueDay))
  };
}

function invoiceState(invoiceCents, limitCents) {
  const percentage = limitCents > 0 ? Math.round((invoiceCents / limitCents) * 100) : 0;
  const availableCents = Math.max(0, limitCents - invoiceCents);
  const overageCents = Math.max(0, invoiceCents - limitCents);
  if (overageCents || invoiceCents === limitCents && limitCents > 0) return { percentage, tone: 'danger', availableCents, overageCents };
  if (percentage >= CARD_WARNING_PERCENTAGE) return { percentage, tone: 'warning', availableCents, overageCents };
  return { percentage, tone: 'calm', availableCents, overageCents };
}

export function cardInvoiceSnapshots(cards, transactions, referenceDate) {
  return cards.map((card) => {
    const cycle = cardInvoiceCycle(card, referenceDate);
    const purchases = transactions.filter((transaction) => transaction.cardId === card.id
      && transaction.direction === 'expense'
      && transaction.occurredOn >= cycle.startsOn
      && transaction.occurredOn <= cycle.closesOn);
    const chargedCents = purchases.reduce((total, transaction) => total + transaction.amountCents, 0);
    const paidCents = transactions.filter((transaction) => transaction.payment?.type === 'cardInvoice'
      && transaction.payment.cardId === card.id
      && transaction.payment.dueOn === cycle.dueOn)
      .reduce((total, transaction) => total + transaction.amountCents, 0);
    const invoiceCents = Math.max(0, chargedCents - paidCents);
    return { ...card, ...cycle, invoiceCents, chargedCents, paidCents, purchaseCount: purchases.length, ...invoiceState(invoiceCents, card.limitCents) };
  });
}
