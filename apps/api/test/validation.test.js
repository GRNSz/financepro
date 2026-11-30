import test from 'node:test';
import assert from 'node:assert/strict';
import { validCardPayment, validDebtPayment, validDocumentId, validInstallmentPlan, validResourceData, validResourceType } from '../src/lib/validation.js';

test('accepts only known resources and safe identifiers', () => {
  assert.equal(validResourceType('transactions'), true);
  assert.equal(validResourceType('scenarios'), true);
  assert.equal(validResourceType('insight-events'), true);
  assert.equal(validResourceType('insight-preferences'), true);
  assert.equal(validResourceType('reconciliations'), true);
  assert.equal(validResourceType('subscriptions'), false);
  assert.equal(validDocumentId('txn_12345678'), true);
  assert.equal(validDocumentId('../users'), false);
});

test('accepts only complete insight preferences', () => {
  const preferences = {
    preferences: {
      budget: { enabled: true, pausedUntil: null },
      forecast: { enabled: false, pausedUntil: null },
      due: { enabled: true, pausedUntil: '2026-08-20' }
    }
  };

  assert.equal(validResourceData('insight-preferences', preferences), true);
  assert.equal(validResourceData('insight-preferences', { preferences: { ...preferences.preferences, due: { enabled: true, pausedUntil: 'invalid' } } }), false);
  assert.equal(validResourceData('insight-preferences', { preferences: { budget: preferences.preferences.budget } }), false);
});

test('accepts only explicit insight history events', () => {
  const event = {
    insightKey: 'budget_budget_food', kind: 'budget', title: 'Alimentação', page: 'budgets', status: 'postponed', occurredOn: '2026-08-12'
  };

  assert.equal(validResourceData('insight-events', event), true);
  assert.equal(validResourceData('insight-events', { ...event, status: 'dismissed' }), false);
  assert.equal(validResourceData('insight-events', { ...event, internalNote: 'hidden' }), false);
});

test('accepts only bounded named scenario profiles', () => {
  const profile = {
    name: 'Com freelance',
    adjustments: [{ description: 'Freelance', type: 'income', amountCents: 150000 }]
  };

  assert.equal(validResourceData('scenarios', profile), true);
  assert.equal(validResourceData('scenarios', { ...profile, adjustments: [] }), false);
  assert.equal(validResourceData('scenarios', { ...profile, adjustments: [{ ...profile.adjustments[0], id: 'scenario_hidden' }] }), false);
});

test('rejects transaction fields not in the public contract', () => {
  const valid = {
    description: 'Mercado', amountCents: 12345, direction: 'expense', occurredOn: '2026-08-12', accountId: 'account_12345678', categoryId: 'category_12345678'
  };
  assert.equal(validResourceData('transactions', valid), true);
  assert.equal(validResourceData('transactions', { ...valid, uid: 'attacker' }), false);
  assert.equal(validResourceData('transactions', { ...valid, amountCents: 12.34 }), false);
});

test('accepts bounded installment plans and rejects ambiguous amounts', () => {
  const transaction = { description: 'Computador', direction: 'expense', occurredOn: '2026-08-12', accountId: 'account_12345678' };
  assert.equal(validInstallmentPlan({ transaction, totalCents: 120000, installments: 12 }), true);
  assert.equal(validInstallmentPlan({ transaction, totalCents: 120000, installments: 121 }), false);
  assert.equal(validInstallmentPlan({ transaction, totalCents: 12.5, installments: 2 }), false);
});

test('requires a different destination account for transfers', () => {
  const transfer = {
    description: 'Reserva mensal', amountCents: 50000, direction: 'transfer', occurredOn: '2026-08-12',
    accountId: 'account_12345678', transferAccountId: 'account_87654321'
  };

  assert.equal(validResourceData('transactions', transfer), true);
  assert.equal(validResourceData('transactions', { ...transfer, transferAccountId: transfer.accountId }), false);
  assert.equal(validResourceData('transactions', { ...transfer, categoryId: 'category_12345678' }), false);
});

test('accepts only bounded payment payloads', () => {
  const payment = { accountId: 'account_12345678', amountCents: 50000, occurredOn: '2026-08-12' };

  assert.equal(validDebtPayment({ ...payment, debtId: 'debt_12345678' }), true);
  assert.equal(validCardPayment({ ...payment, cardId: 'card_12345678', dueOn: '2026-08-17' }), true);
  assert.equal(validCardPayment({ ...payment, cardId: 'card_12345678' }), false);
  assert.equal(validDebtPayment({ ...payment, debtId: 'debt_12345678', amountCents: 0 }), false);
  assert.equal(validDebtPayment({ ...payment, debtId: 'debt_12345678', unexpected: true }), false);
});
