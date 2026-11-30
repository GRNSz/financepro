function monthRange(referenceMonth, count) {
  const [year, month] = referenceMonth.split('-').map(Number);
  return Array.from({ length: count }, (_, index) => {
    const date = new Date(Date.UTC(year, month - count + index, 1));
    return date.toISOString().slice(0, 7);
  });
}

function monthTransactions(transactions, month) {
  return transactions.filter((transaction) => transaction.occurredOn?.startsWith(month));
}

function totals(transactions) {
  return transactions.reduce((summary, transaction) => ({
    incomeCents: summary.incomeCents + (transaction.direction === 'income' ? transaction.amountCents : 0),
    expenseCents: summary.expenseCents + (transaction.direction === 'expense' && !transaction.payment ? transaction.amountCents : 0)
  }), { incomeCents: 0, expenseCents: 0 });
}

export function monthlyReport(transactions, categories, month) {
  const summary = totals(monthTransactions(transactions, month));
  const categoryNames = new Map(categories.map((category) => [category.id, category.name]));
  const expensesByCategory = new Map();

  monthTransactions(transactions, month).forEach((transaction) => {
    if (transaction.direction !== 'expense' || transaction.payment) return;
    const categoryId = transaction.categoryId || '';
    expensesByCategory.set(categoryId, (expensesByCategory.get(categoryId) || 0) + transaction.amountCents);
  });

  const categoriesByExpense = [...expensesByCategory.entries()]
    .map(([categoryId, amountCents]) => ({
      categoryId,
      name: categoryNames.get(categoryId) || 'Sem categoria',
      amountCents,
      percentage: summary.expenseCents ? Math.round((amountCents / summary.expenseCents) * 100) : 0
    }))
    .sort((first, second) => second.amountCents - first.amountCents || first.name.localeCompare(second.name, 'pt-BR'));

  return { ...summary, balanceCents: summary.incomeCents - summary.expenseCents, categories: categoriesByExpense };
}

export function incomeExpenseEvolution(transactions, referenceMonth, count = 6) {
  return monthRange(referenceMonth, count).map((month) => ({ month, ...totals(monthTransactions(transactions, month)) }));
}
