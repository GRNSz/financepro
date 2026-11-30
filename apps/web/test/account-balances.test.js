import assert from 'node:assert/strict';
import test from 'node:test';
import { accountBalances } from '../src/lib/account-balances.js';

test('reflects a transfer as a debit at origin and credit at destination', () => {
  const balances = accountBalances([
    { id: 'account_main', openingBalanceCents: 100000 },
    { id: 'account_savings', openingBalanceCents: 25000 }
  ], [{ direction: 'transfer', accountId: 'account_main', transferAccountId: 'account_savings', amountCents: 30000 }]);

  assert.deepEqual(Object.fromEntries(balances), { account_main: 70000, account_savings: 55000 });
});

test('deducts the account only when a card invoice payment is registered', () => {
  const balances = accountBalances([{ id: 'account_main', openingBalanceCents: 100000 }], [
    { direction: 'expense', accountId: 'account_main', cardId: 'card_main', amountCents: 25000 },
    { direction: 'expense', accountId: 'account_main', amountCents: 25000, payment: { type: 'cardInvoice', cardId: 'card_main', dueOn: '2026-08-17' } }
  ]);

  assert.equal(balances.get('account_main'), 75000);
});
