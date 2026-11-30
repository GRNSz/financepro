function matchesSearch(transaction, search) {
  if (!search) return true;
  const text = `${transaction.description || ''} ${transaction.notes || ''}`.toLocaleLowerCase('pt-BR');
  return text.includes(search.toLocaleLowerCase('pt-BR'));
}

function matchesFilters(transaction, filters) {
  if (!matchesSearch(transaction, filters.search)) return false;
  if (filters.month && !transaction.occurredOn?.startsWith(filters.month)) return false;
  if (filters.categoryId && transaction.categoryId !== filters.categoryId) return false;
  if (filters.accountId && transaction.accountId !== filters.accountId && transaction.transferAccountId !== filters.accountId) return false;
  return !filters.cardId || transaction.cardId === filters.cardId;
}

export function filterTransactions(transactions, filters = {}) {
  return transactions.filter((transaction) => matchesFilters(transaction, filters))
    .sort((first, second) => second.occurredOn.localeCompare(first.occurredOn));
}
