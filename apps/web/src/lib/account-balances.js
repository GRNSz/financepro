export function accountBalances(accounts, transactions) {
  const balances = new Map(accounts.map((account) => [account.id, account.openingBalanceCents || 0]));
  transactions.forEach((transaction) => {
    if (transaction.direction === 'income') balances.set(transaction.accountId, (balances.get(transaction.accountId) || 0) + transaction.amountCents);
    if (transaction.direction === 'expense' && !transaction.cardId) balances.set(transaction.accountId, (balances.get(transaction.accountId) || 0) - transaction.amountCents);
    if (transaction.direction === 'transfer') {
      balances.set(transaction.accountId, (balances.get(transaction.accountId) || 0) - transaction.amountCents);
      balances.set(transaction.transferAccountId, (balances.get(transaction.transferAccountId) || 0) + transaction.amountCents);
    }
  });
  return balances;
}
