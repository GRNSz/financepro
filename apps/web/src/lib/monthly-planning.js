import { budgetSnapshots } from './budget-metrics.js';

function nextMonth(referenceDate) {
  const [year, month] = referenceDate.slice(0, 7).split('-').map(Number);
  return new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 7);
}

function daysInMonth(month) {
  const [year, monthNumber] = month.split('-').map(Number);
  return new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
}

function roundUpToHundreds(amountCents) {
  return Math.ceil(amountCents / 10000) * 10000;
}

function monthsUntil(referenceDate, targetDate) {
  const days = Math.max(0, (new Date(`${targetDate}T12:00:00Z`) - new Date(`${referenceDate}T12:00:00Z`)) / 86400000);
  return Math.max(1, Math.ceil(days / 30));
}

export function monthlyPlanning({ budgets, goals, transactions, referenceDate }) {
  const month = referenceDate.slice(0, 7);
  const followingMonth = nextMonth(referenceDate);
  const elapsedDays = new Date(`${referenceDate}T12:00:00Z`).getUTCDate();
  const nextMonthBudgets = new Set(budgets.filter((budget) => budget.month === followingMonth).map((budget) => budget.categoryId));
  const budgetSuggestions = budgetSnapshots(budgets, transactions)
    .filter((budget) => budget.month === month && budget.spentCents > 0)
    .map((budget) => {
      const projectedCents = roundUpToHundreds((budget.spentCents / elapsedDays) * daysInMonth(followingMonth));
      return {
        id: budget.id, name: budget.name, categoryId: budget.categoryId, currentLimitCents: budget.limitCents,
        projectedCents, suggestedLimitCents: Math.max(budget.limitCents, projectedCents), month: followingMonth,
        alreadyPlanned: nextMonthBudgets.has(budget.categoryId)
      };
    })
    // A category that is already planned for the next month must not generate a duplicate suggestion.
    .filter((budget) => !budget.alreadyPlanned)
    .sort((first, second) => second.projectedCents - first.projectedCents)
    .slice(0, 3);
  const goalSuggestions = goals.filter((goal) => goal.targetDate && goal.targetDate >= referenceDate && goal.savedCents < goal.targetCents)
    .map((goal) => {
      const remainingCents = goal.targetCents - goal.savedCents;
      const months = monthsUntil(referenceDate, goal.targetDate);
      return { id: goal.id, name: goal.name, targetDate: goal.targetDate, remainingCents, months, monthlyContributionCents: Math.ceil(remainingCents / months) };
    })
    .sort((first, second) => first.targetDate.localeCompare(second.targetDate))
    .slice(0, 3);

  return { month, followingMonth, budgetSuggestions, goalSuggestions };
}
