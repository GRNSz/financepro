import { PLAN_LIMITS } from '@poupafy/contracts';
import { db, FieldValue } from './firebase.js';
import { followingOccurrenceOn, nextOccurrenceOn } from './recurrence-schedule.js';
import { entitlementFrom, subscriptionFor as readSubscription } from './subscriptions.js';

const MAX_CATCH_UP_OCCURRENCES = 120;

function collection(uid, resource) {
  return db.collection('users').doc(uid).collection(resource);
}

function receipt(uid, commandId) {
  return db.collection('command_receipts').doc(uid).collection('commands').doc(commandId);
}

export async function listResources(uid, resource, pageSize, cursor) {
  let query = collection(uid, resource).orderBy('updatedAt', 'desc').limit(pageSize + 1);
  if (cursor) {
    const cursorDocument = await collection(uid, resource).doc(cursor).get();
    if (!cursorDocument.exists) return { items: [], cursor: null };
    query = query.startAfter(cursorDocument);
  }
  const snapshot = await query.get();
  const documents = snapshot.docs.slice(0, pageSize);
  return {
    items: documents.map((document) => ({ id: document.id, ...document.data() })),
    cursor: snapshot.docs.length > pageSize ? documents.at(-1).id : null
  };
}

export async function getResource(uid, resource, id) {
  const document = await collection(uid, resource).doc(id).get();
  return document.exists ? { id: document.id, ...document.data() } : null;
}

async function ownedDocument(uid, resource, id) {
  const document = await collection(uid, resource).doc(id).get();
  return document.exists ? document.data() : null;
}

/** Ensures foreign IDs in a command point only to resources owned by the same UID. */
export async function validateOwnedReferences(uid, resource, data) {
  const required = [];
  if (['transactions', 'recurring'].includes(resource)) required.push(['accounts', data.accountId]);
  if (resource === 'transactions' && data.transferAccountId) required.push(['accounts', data.transferAccountId]);
  if (['transactions', 'recurring', 'budgets'].includes(resource) && data.categoryId) required.push(['categories', data.categoryId]);
  if (resource === 'transactions' && data.cardId) required.push(['cards', data.cardId]);
  if (resource === 'reconciliations') required.push([data.targetType === 'account' ? 'accounts' : 'cards', data.targetId]);
  const resolved = await Promise.all(required.map(async ([type, id]) => [type, await ownedDocument(uid, type, id)]));
  if (resolved.some(([, document]) => !document)) return false;
  const category = resolved.find(([type]) => type === 'categories')?.[1];
  if (category && resource !== 'budgets' && data.direction !== 'transfer' && category.type !== data.direction) return false;
  return true;
}

export async function canDeleteResource(uid, resource, id) {
  const relationships = {
    accounts: [['transactions', 'accountId'], ['transactions', 'transferAccountId'], ['recurring', 'accountId']],
    cards: [['transactions', 'cardId'], ['transactions', 'payment.cardId']],
    debts: [['transactions', 'payment.debtId']],
    categories: [['transactions', 'categoryId'], ['recurring', 'categoryId'], ['budgets', 'categoryId']]
  };
  const targets = relationships[resource];
  if (!targets) return true;
  const matches = await Promise.all(targets.map(([target, field]) => collection(uid, target).where(field, '==', id).limit(1).get()));
  return matches.every((match) => match.empty);
}

export async function executeCommand({ uid, commandId, operation }) {
  const receiptRef = receipt(uid, commandId);
  const previous = await receiptRef.get();
  if (previous.exists) return { replay: true, ...previous.data() };

  const result = await db.runTransaction(async (transaction) => {
    const seen = await transaction.get(receiptRef);
    if (seen.exists) return { replay: true, ...seen.data() };
    const response = await operation(transaction);
    transaction.create(receiptRef, {
      ...response,
      commandId,
      createdAt: FieldValue.serverTimestamp(),
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
    });
    return { replay: false, ...response };
  });
  return result;
}

export async function putResource({ uid, resource, id, data, ifMatch }) {
  const document = collection(uid, resource).doc(id);
  return db.runTransaction(async (transaction) => {
    const existing = await transaction.get(document);
    const currentRevision = existing.exists ? existing.data().revision || 0 : 0;
    if (ifMatch != null && Number(ifMatch) !== currentRevision) {
      const error = new Error('CONFLICT');
      error.code = 'CONFLICT';
      throw error;
    }
    const normalized = resource === 'recurring' ? {
      ...data,
      nextOccurrenceOn: existing.exists ? existing.data().nextOccurrenceOn : nextOccurrenceOn(data.dayOfMonth, data.startsOn)
    } : data;
    const next = {
      ...normalized,
      revision: currentRevision + 1,
      updatedAt: FieldValue.serverTimestamp(),
      ...(existing.exists ? {} : { createdAt: FieldValue.serverTimestamp() })
    };
    transaction.set(document, next, { merge: false });
    return { id, ...data, revision: next.revision };
  });
}

export async function createInstallmentTransactions({ uid, commandId, transaction, totalCents, installments }) {
  return executeCommand({ uid, commandId, operation: async (firestoreTransaction) => {
    const groupId = `installment_${commandId}`;
    const base = Math.floor(totalCents / installments);
    const remainder = totalCents % installments;
    const created = [];
    for (let index = 0; index < installments; index += 1) {
      const reference = collection(uid, 'transactions').doc();
      const occurredOn = index === 0 ? transaction.occurredOn : followingOccurrenceOn(transaction.occurredOn, new Date(`${transaction.occurredOn}T12:00:00Z`).getUTCDate());
      const amountCents = base + (index < remainder ? 1 : 0);
      firestoreTransaction.create(reference, { ...transaction, amountCents, occurredOn, installment: { groupId, current: index + 1, total: installments }, revision: 1, createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
      created.push({ id: reference.id, amountCents, occurredOn, current: index + 1 });
    }
    return { data: { groupId, installments: created } };
  } });
}

function reconciliationError(code) {
  const error = new Error(code);
  error.code = code;
  return error;
}

export async function resolveAccountReconciliation({ uid, commandId, reconciliationId }) {
  return executeCommand({ uid, commandId, operation: async (firestoreTransaction) => {
    const reconciliationRef = collection(uid, 'reconciliations').doc(reconciliationId);
    const reconciliationDocument = await firestoreTransaction.get(reconciliationRef);
    if (!reconciliationDocument.exists) throw reconciliationError('RECONCILIATION_NOT_FOUND');
    const reconciliation = reconciliationDocument.data();
    if (reconciliation.targetType !== 'account') throw reconciliationError('RECONCILIATION_REVIEW_REQUIRED');
    if (reconciliation.resolutionTransactionId || reconciliation.differenceCents === 0) throw reconciliationError('RECONCILIATION_NOT_ACTIONABLE');
    const accountRef = collection(uid, 'accounts').doc(reconciliation.targetId);
    const accountDocument = await firestoreTransaction.get(accountRef);
    if (!accountDocument.exists) throw reconciliationError('RECONCILIATION_TARGET_NOT_FOUND');
    const account = accountDocument.data();
    const transactionRef = collection(uid, 'transactions').doc();
    const direction = reconciliation.differenceCents > 0 ? 'income' : 'expense';
    const amountCents = Math.abs(reconciliation.differenceCents);
    const resolvedOn = new Date().toISOString().slice(0, 10);
    const transaction = {
      description: `Ajuste de conciliação: ${account.name}`.slice(0, 140), amountCents, direction,
      occurredOn: reconciliation.referenceDate, accountId: reconciliation.targetId,
      notes: `Ajuste gerado pela conciliação de ${reconciliation.referenceDate}.`, revision: 1
    };
    const resolvedReconciliation = {
      id: reconciliationId, targetType: reconciliation.targetType, targetId: reconciliation.targetId,
      referenceDate: reconciliation.referenceDate, statementBalanceCents: reconciliation.statementBalanceCents,
      calculatedBalanceCents: reconciliation.calculatedBalanceCents, differenceCents: reconciliation.differenceCents,
      ...(reconciliation.notes ? { notes: reconciliation.notes } : {}), resolutionTransactionId: transactionRef.id,
      resolvedOn, revision: (reconciliation.revision || 0) + 1
    };
    firestoreTransaction.create(transactionRef, { ...transaction, createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
    firestoreTransaction.update(reconciliationRef, { resolutionTransactionId: transactionRef.id, resolvedOn, revision: resolvedReconciliation.revision, updatedAt: FieldValue.serverTimestamp() });
    return { data: { reconciliation: resolvedReconciliation, transaction: { id: transactionRef.id, ...transaction } } };
  } });
}

function paymentError(code) {
  const error = new Error(code);
  error.code = code;
  return error;
}

function dateForMonth(year, month, day) {
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month, Math.min(day, lastDay)));
}

function cardPaymentCycle(card, referenceDate) {
  const [year, month, day] = referenceDate.split('-').map(Number);
  const closingThisMonth = dateForMonth(year, month - 1, card.closingDay);
  const reference = dateForMonth(year, month - 1, day);
  const closesOn = reference <= closingThisMonth ? closingThisMonth : dateForMonth(year, month, card.closingDay);
  const previousClosing = reference <= closingThisMonth ? dateForMonth(year, month - 2, card.closingDay) : closingThisMonth;
  const dueMonth = closesOn.getUTCMonth() + (card.dueDay < card.closingDay ? 1 : 0);
  const dueOn = dateForMonth(closesOn.getUTCFullYear(), dueMonth, card.dueDay).toISOString().slice(0, 10);
  return { startsOn: new Date(previousClosing.getTime() + 86400000).toISOString().slice(0, 10), closesOn: closesOn.toISOString().slice(0, 10), dueOn };
}

async function outstandingCardInvoice({ uid, card, dueOn, occurredOn, firestoreTransaction }) {
  const cycle = cardPaymentCycle(card, occurredOn);
  if (cycle.dueOn !== dueOn) throw paymentError('INVALID_CARD_INVOICE');
  const [purchases, payments] = await Promise.all([
    firestoreTransaction.get(collection(uid, 'transactions').where('cardId', '==', card.id)),
    firestoreTransaction.get(collection(uid, 'transactions').where('payment.cardId', '==', card.id))
  ]);
  const chargedCents = purchases.docs.reduce((total, document) => {
    const transaction = document.data();
    return transaction.direction === 'expense' && transaction.occurredOn >= cycle.startsOn && transaction.occurredOn <= cycle.closesOn ? total + transaction.amountCents : total;
  }, 0);
  const paidCents = payments.docs.reduce((total, document) => {
    const transaction = document.data();
    return transaction.payment?.type === 'cardInvoice' && transaction.payment.dueOn === dueOn ? total + transaction.amountCents : total;
  }, 0);
  return Math.max(0, chargedCents - paidCents);
}

export async function createCardPayment({ uid, commandId, payment }) {
  return executeCommand({ uid, commandId, operation: async (firestoreTransaction) => {
    const cardRef = collection(uid, 'cards').doc(payment.cardId);
    const cardDocument = await firestoreTransaction.get(cardRef);
    if (!cardDocument.exists) throw paymentError('PAYMENT_TARGET_NOT_FOUND');
    const card = { id: cardDocument.id, ...cardDocument.data() };
    const outstandingCents = await outstandingCardInvoice({ uid, card, ...payment, firestoreTransaction });
    if (payment.amountCents > outstandingCents) throw paymentError('PAYMENT_AMOUNT_EXCEEDS_BALANCE');
    const transactionRef = collection(uid, 'transactions').doc();
    firestoreTransaction.create(transactionRef, {
      description: `Pagamento de fatura: ${card.name}`, amountCents: payment.amountCents, direction: 'expense', occurredOn: payment.occurredOn, accountId: payment.accountId,
      payment: { type: 'cardInvoice', cardId: payment.cardId, dueOn: payment.dueOn }, revision: 1,
      createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp()
    });
    return { data: { id: transactionRef.id, outstandingCents: outstandingCents - payment.amountCents } };
  } });
}

export async function createDebtPayment({ uid, commandId, payment }) {
  return executeCommand({ uid, commandId, operation: async (firestoreTransaction) => {
    const debtRef = collection(uid, 'debts').doc(payment.debtId);
    const debtDocument = await firestoreTransaction.get(debtRef);
    if (!debtDocument.exists) throw paymentError('PAYMENT_TARGET_NOT_FOUND');
    const debt = debtDocument.data();
    if (payment.amountCents > debt.balanceCents) throw paymentError('PAYMENT_AMOUNT_EXCEEDS_BALANCE');
    const transactionRef = collection(uid, 'transactions').doc();
    firestoreTransaction.create(transactionRef, {
      description: `Pagamento de dívida: ${debt.name}`, amountCents: payment.amountCents, direction: 'expense', occurredOn: payment.occurredOn, accountId: payment.accountId,
      payment: { type: 'debt', debtId: payment.debtId }, revision: 1,
      createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp()
    });
    firestoreTransaction.update(debtRef, {
      balanceCents: debt.balanceCents - payment.amountCents, revision: (debt.revision || 0) + 1, updatedAt: FieldValue.serverTimestamp()
    });
    return { data: { id: transactionRef.id, balanceCents: debt.balanceCents - payment.amountCents } };
  } });
}

function materializedTransaction(uid, recurringId, occurrence) {
  return collection(uid, 'transactions').doc(`recurring_${recurringId}_${occurrence}`);
}

async function materializeRecurring(reference, today) {
  let created = 0;
  for (let index = 0; index < MAX_CATCH_UP_OCCURRENCES; index += 1) {
    const result = await db.runTransaction(async (firestoreTransaction) => {
      const current = await firestoreTransaction.get(reference.ref);
      if (!current.exists) return { due: false, created: false };
      const recurring = current.data();
      if (!recurring.active || !recurring.nextOccurrenceOn || recurring.nextOccurrenceOn > today) return { due: false, created: false };
      const uid = reference.ref.parent.parent.id;
      const occurrence = recurring.nextOccurrenceOn;
      const transactionRef = materializedTransaction(uid, reference.id, occurrence);
      const existingTransaction = await firestoreTransaction.get(transactionRef);
      if (!existingTransaction.exists) {
        firestoreTransaction.create(transactionRef, {
          description: recurring.description, amountCents: recurring.amountCents, direction: recurring.direction,
          occurredOn: occurrence, accountId: recurring.accountId,
          ...(recurring.categoryId ? { categoryId: recurring.categoryId } : {}),
          recurringId: reference.id, revision: 1, createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp()
        });
      }
      firestoreTransaction.update(reference.ref, {
        nextOccurrenceOn: followingOccurrenceOn(occurrence, recurring.dayOfMonth),
        updatedAt: FieldValue.serverTimestamp(), revision: (recurring.revision || 0) + 1
      });
      return { due: true, created: !existingTransaction.exists };
    });
    if (!result.due) break;
    if (result.created) created += 1;
  }
  return created;
}

async function materializeReferences(references, today) {
  let created = 0;
  for (const reference of references) created += await materializeRecurring(reference, today);
  return { processed: references.length, created };
}

export async function materializeRecurrences(today = new Date().toISOString().slice(0, 10)) {
  const eligible = await db.collectionGroup('recurring').where('active', '==', true).where('nextOccurrenceOn', '<=', today).limit(100).get();
  return materializeReferences(eligible.docs, today);
}

export async function materializeUserRecurrences(uid, today = new Date().toISOString().slice(0, 10)) {
  const eligible = await collection(uid, 'recurring').where('active', '==', true).where('nextOccurrenceOn', '<=', today).limit(100).get();
  return materializeReferences(eligible.docs, today);
}

export async function deleteResource({ uid, resource, id, ifMatch }) {
  const document = collection(uid, resource).doc(id);
  return db.runTransaction(async (transaction) => {
    const existing = await transaction.get(document);
    if (!existing.exists) return { id, deleted: true };
    const currentRevision = existing.data().revision || 0;
    if (ifMatch != null && Number(ifMatch) !== currentRevision) {
      const error = new Error('CONFLICT');
      error.code = 'CONFLICT';
      throw error;
    }
    if (resource === 'transactions' && existing.data().payment?.type === 'debt') {
      const debtRef = collection(uid, 'debts').doc(existing.data().payment.debtId);
      const debtDocument = await transaction.get(debtRef);
      if (!debtDocument.exists) throw paymentError('PAYMENT_TARGET_NOT_FOUND');
      const debt = debtDocument.data();
      transaction.update(debtRef, {
        balanceCents: debt.balanceCents + existing.data().amountCents,
        revision: (debt.revision || 0) + 1, updatedAt: FieldValue.serverTimestamp()
      });
    }
    transaction.delete(document);
    return { id, deleted: true };
  });
}

export async function canCreate(uid, resource) {
  const subscription = await db.collection('subscriptions').doc(uid).get();
  const plan = entitlementFrom(subscription.exists ? subscription.data() : {});
  const limit = PLAN_LIMITS[plan][resource];
  if (limit == null) return true;
  const current = await collection(uid, resource).count().get();
  return current.data().count < limit;
}

export async function subscriptionFor(uid) {
  return readSubscription(uid);
}
