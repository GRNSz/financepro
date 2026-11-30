import assert from 'node:assert/strict';
import test from 'node:test';
import { filterTransactions } from '../src/lib/transaction-filters.js';

const transactions = [
  { id: 'transaction_market', description: 'Mercado', notes: 'Compra da semana', occurredOn: '2026-08-10', categoryId: 'category_food', accountId: 'account_main', cardId: 'card_main' },
  { id: 'transaction_fuel', description: 'Combustível', occurredOn: '2026-08-12', categoryId: 'category_transport', accountId: 'account_main' },
  { id: 'transaction_restaurant', description: 'Restaurante', occurredOn: '2026-07-18', categoryId: 'category_food', accountId: 'account_secondary', cardId: 'card_other' }
];

test('finds transactions by description or note and orders them by newest date', () => {
  const result = filterTransactions(transactions, { search: 'compra' });

  assert.deepEqual(result.map((transaction) => transaction.id), ['transaction_market']);
});

test('combines period, category, account, and card filters', () => {
  const result = filterTransactions(transactions, {
    month: '2026-08', categoryId: 'category_food', accountId: 'account_main', cardId: 'card_main'
  });

  assert.deepEqual(result.map((transaction) => transaction.id), ['transaction_market']);
});

test('returns every transaction in reverse chronological order without filters', () => {
  const result = filterTransactions(transactions);

  assert.deepEqual(result.map((transaction) => transaction.id), ['transaction_fuel', 'transaction_market', 'transaction_restaurant']);
});

test('finds a transfer from either its origin or destination account', () => {
  const transfer = { id: 'transaction_transfer', description: 'Reserva', occurredOn: '2026-08-13', accountId: 'account_main', transferAccountId: 'account_secondary' };

  assert.equal(filterTransactions([transfer], { accountId: 'account_secondary' }).length, 1);
});
