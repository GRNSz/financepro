export const BUDGET_WARNING_PERCENTAGE = 80;

function budgetKey(month, categoryId) {
  return `${month}:${categoryId}`;
}

function budgetState(spentCents, limitCents) {
  const percentage = limitCents > 0 ? Math.round((spentCents / limitCents) * 100) : 0;
  const overageCents = Math.max(0, spentCents - limitCents);
  const availableCents = Math.max(0, limitCents - spentCents);
  if (overageCents || spentCents === limitCents && limitCents > 0) return { percentage, tone: 'danger', availableCents, overageCents };
  if (percentage >= BUDGET_WARNING_PERCENTAGE) return { percentage, tone: 'warning', availableCents, overageCents };
  return { percentage, tone: 'calm', availableCents, overageCents };
}

export function budgetSnapshots(budgets, transactions) {
  const spentByBudget = new Map();
  transactions.forEach((transaction) => {
    if (transaction.direction !== 'expense' || !transaction.categoryId) return;
    const month = transaction.occurredOn?.slice(0, 7);
    const key = month && budgetKey(month, transaction.categoryId);
    if (key) spentByBudget.set(key, (spentByBudget.get(key) || 0) + transaction.amountCents);
  });
  return budgets.map((budget) => {
    const spentCents = spentByBudget.get(budgetKey(budget.month, budget.categoryId)) || 0;
    return { ...budget, spentCents, ...budgetState(spentCents, budget.limitCents) };
  });
}
