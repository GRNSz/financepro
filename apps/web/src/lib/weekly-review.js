function dateOffset(referenceDate, days) {
  const date = new Date(`${referenceDate}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function weeklyReview({ transactions, insightEvents, insights, referenceDate }) {
  const startsOn = dateOffset(referenceDate, -6);
  const weeklyTransactions = transactions.filter((transaction) => transaction.occurredOn >= startsOn && transaction.occurredOn <= referenceDate && !transaction.payment && transaction.direction !== 'transfer');
  const incomeCents = weeklyTransactions.reduce((total, transaction) => total + (transaction.direction === 'income' ? transaction.amountCents : 0), 0);
  const expenseCents = weeklyTransactions.reduce((total, transaction) => total + (transaction.direction === 'expense' ? transaction.amountCents : 0), 0);
  return {
    startsOn,
    endsOn: referenceDate,
    incomeCents,
    expenseCents,
    balanceCents: incomeCents - expenseCents,
    transactionCount: weeklyTransactions.length,
    postponed: insightEvents.filter((event) => event.status === 'postponed').slice(0, 3),
    priorities: insights.slice(0, 3)
  };
}
