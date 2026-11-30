import { budgetSnapshots } from './budget-metrics.js';
import { cashFlowForecast } from './cash-flow-forecast.js';
import { dueAlerts } from './due-alerts.js';

const priority = { danger: 0, warning: 1, calm: 2 };

export function financialInsights({ accounts, budgets, cards, debts, recurring, transactions, referenceDate }) {
  const currentMonth = referenceDate.slice(0, 7);
  const budget = budgetSnapshots(budgets, transactions)
    .filter((item) => item.month === currentMonth && item.tone !== 'calm')
    .sort((first, second) => priority[first.tone] - priority[second.tone] || second.percentage - first.percentage)[0];
  const due = dueAlerts({ cards, debts, recurring, transactions, referenceDate })[0];
  const negativeMonth = cashFlowForecast({ accounts, cards, debts, recurring, transactions, referenceDate })
    .find((month) => month.closingBalanceCents < 0);
  const insights = [];

  if (budget) insights.push({
    id: `budget_${budget.id}`, kind: 'budget', tone: budget.tone, page: 'budgets', action: 'Revisar orçamento',
    title: budget.name, percentage: budget.percentage, overageCents: budget.overageCents, availableCents: budget.availableCents
  });
  if (negativeMonth) insights.push({
    id: `forecast_${negativeMonth.month}`, kind: 'forecast', tone: 'danger', page: 'reports', action: 'Ajustar projeção',
    title: negativeMonth.month, closingBalanceCents: negativeMonth.closingBalanceCents
  });
  if (due) insights.push({
    id: `due_${due.id}`, kind: 'due', tone: due.tone, page: due.page, action: 'Ver vencimento',
    title: due.title, dueOn: due.dueOn, daysAway: due.daysAway, amountCents: due.amountCents, dueKind: due.kind
  });

  return insights.sort((first, second) => priority[first.tone] - priority[second.tone]).slice(0, 3) || [];
}
