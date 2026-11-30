import { RESOURCE_TYPES } from '@poupafy/contracts';

const id = /^[a-zA-Z0-9_-]{8,64}$/;
const date = /^\d{4}-\d{2}-\d{2}$/;
const money = (value) => Number.isSafeInteger(value) && Math.abs(value) <= 999999999999;
const text = (value, max = 120) => typeof value === 'string' && value.trim().length > 0 && value.trim().length <= max;
const optionalText = (value, max = 120) => value == null || (typeof value === 'string' && value.trim().length <= max);
const only = (value, allowed) => Object.keys(value).every((key) => allowed.includes(key));

function validScenarioAdjustment(value) {
  return value && typeof value === 'object' && !Array.isArray(value)
    && only(value, ['description', 'type', 'amountCents']) && text(value.description, 80)
    && ['income', 'expense'].includes(value.type) && money(value.amountCents) && value.amountCents > 0;
}

function validInsightPreference(value) {
  return value && typeof value === 'object' && !Array.isArray(value)
    && only(value, ['enabled', 'pausedUntil']) && typeof value.enabled === 'boolean'
    && (value.pausedUntil == null || date.test(value.pausedUntil));
}

function validPayment(data, target) {
  return data && typeof data === 'object' && !Array.isArray(data)
    && only(data, [target, 'accountId', 'amountCents', 'occurredOn', ...(target === 'cardId' ? ['dueOn'] : [])])
    && id.test(data[target]) && id.test(data.accountId) && money(data.amountCents) && data.amountCents > 0
    && date.test(data.occurredOn) && (target !== 'cardId' || date.test(data.dueOn));
}

const validators = {
  accounts(data) {
    return only(data, ['name', 'kind', 'openingBalanceCents', 'color']) && text(data.name, 80)
      && ['cash', 'bank', 'investment'].includes(data.kind) && money(data.openingBalanceCents)
      && optionalText(data.color, 16);
  },
  cards(data) {
    return only(data, ['name', 'closingDay', 'dueDay', 'limitCents', 'color']) && text(data.name, 80)
      && Number.isInteger(data.closingDay) && data.closingDay >= 1 && data.closingDay <= 31
      && Number.isInteger(data.dueDay) && data.dueDay >= 1 && data.dueDay <= 31 && money(data.limitCents)
      && optionalText(data.color, 16);
  },
  categories(data) {
    return only(data, ['name', 'type', 'color', 'icon']) && text(data.name, 60)
      && ['income', 'expense'].includes(data.type) && optionalText(data.color, 16) && optionalText(data.icon, 32);
  },
  transactions(data) {
    const isTransfer = data.direction === 'transfer';
    return only(data, ['description', 'amountCents', 'direction', 'occurredOn', 'accountId', 'transferAccountId', 'categoryId', 'cardId', 'notes', 'installment'])
      && text(data.description, 140) && money(data.amountCents) && data.amountCents !== 0
      && ['income', 'expense', 'transfer'].includes(data.direction) && date.test(data.occurredOn)
      && id.test(data.accountId) && (data.categoryId == null || id.test(data.categoryId))
      && (data.cardId == null || id.test(data.cardId)) && optionalText(data.notes, 1000)
      && (data.installment == null || (Number.isInteger(data.installment.current) && Number.isInteger(data.installment.total)
        && data.installment.current >= 1 && data.installment.total >= data.installment.current && data.installment.total <= 120))
      && (isTransfer
        ? id.test(data.transferAccountId) && data.transferAccountId !== data.accountId && data.categoryId == null && data.cardId == null && data.installment == null
        : data.transferAccountId == null);
  },
  budgets(data) {
    return only(data, ['name', 'month', 'limitCents', 'categoryId']) && text(data.name, 80)
      && /^\d{4}-\d{2}$/.test(data.month) && money(data.limitCents) && data.limitCents >= 0 && id.test(data.categoryId);
  },
  goals(data) {
    return only(data, ['name', 'targetCents', 'savedCents', 'targetDate']) && text(data.name, 80)
      && money(data.targetCents) && data.targetCents > 0 && money(data.savedCents) && data.savedCents >= 0
      && (data.targetDate == null || date.test(data.targetDate));
  },
  debts(data) {
    return only(data, ['name', 'balanceCents', 'interestRateBps', 'dueDay']) && text(data.name, 80)
      && money(data.balanceCents) && data.balanceCents >= 0 && Number.isInteger(data.interestRateBps)
      && data.interestRateBps >= 0 && data.interestRateBps <= 100000 && Number.isInteger(data.dueDay)
      && data.dueDay >= 1 && data.dueDay <= 31;
  },
  savings(data) {
    return only(data, ['name', 'balanceCents', 'targetCents']) && text(data.name, 80)
      && money(data.balanceCents) && data.balanceCents >= 0 && money(data.targetCents) && data.targetCents >= 0;
  },
  recurring(data) {
    return only(data, ['description', 'amountCents', 'direction', 'dayOfMonth', 'accountId', 'categoryId', 'active', 'startsOn'])
      && text(data.description, 140) && money(data.amountCents) && data.amountCents !== 0
      && ['income', 'expense'].includes(data.direction) && Number.isInteger(data.dayOfMonth)
      && data.dayOfMonth >= 1 && data.dayOfMonth <= 31 && id.test(data.accountId)
      && (data.categoryId == null || id.test(data.categoryId)) && typeof data.active === 'boolean'
      && (data.startsOn == null || date.test(data.startsOn));
  },
  scenarios(data) {
    return only(data, ['name', 'adjustments']) && text(data.name, 80)
      && Array.isArray(data.adjustments) && data.adjustments.length >= 1 && data.adjustments.length <= 20
      && data.adjustments.every(validScenarioAdjustment);
  },
  'insight-events'(data) {
    return only(data, ['insightKey', 'kind', 'title', 'page', 'status', 'occurredOn'])
      && text(data.insightKey, 120) && ['budget', 'forecast', 'due'].includes(data.kind) && text(data.title, 100)
      && ['budgets', 'reports', 'cards', 'debts', 'recurring'].includes(data.page)
      && ['seen', 'resolved', 'postponed'].includes(data.status) && date.test(data.occurredOn);
  },
  'insight-preferences'(data) {
    const preferences = data?.preferences;
    return only(data, ['preferences']) && preferences && typeof preferences === 'object' && !Array.isArray(preferences)
      && only(preferences, ['budget', 'forecast', 'due'])
      && ['budget', 'forecast', 'due'].every((kind) => validInsightPreference(preferences[kind]));
  },
  reconciliations(data) {
    return only(data, ['targetType', 'targetId', 'referenceDate', 'statementBalanceCents', 'calculatedBalanceCents', 'differenceCents', 'notes'])
      && ['account', 'card'].includes(data.targetType) && id.test(data.targetId) && date.test(data.referenceDate)
      && money(data.statementBalanceCents) && money(data.calculatedBalanceCents) && money(data.differenceCents)
      && data.differenceCents === data.statementBalanceCents - data.calculatedBalanceCents
      && optionalText(data.notes, 500);
  }
};

export function validResourceType(type) { return RESOURCE_TYPES.includes(type); }
export function validDocumentId(value) { return typeof value === 'string' && id.test(value); }
export function validResourceData(type, data) {
  return data && typeof data === 'object' && !Array.isArray(data) && validators[type]?.(data) === true;
}

export function validInstallmentPlan(data) {
  if (!data || typeof data !== 'object' || !only(data, ['transaction', 'totalCents', 'installments'])) return false;
  if (!Number.isSafeInteger(data.totalCents) || data.totalCents <= 0 || data.totalCents > 999999999999) return false;
  if (!Number.isInteger(data.installments) || data.installments < 2 || data.installments > 120) return false;
  return validResourceData('transactions', { ...data.transaction, amountCents: data.totalCents });
}

export function validCardPayment(data) { return validPayment(data, 'cardId'); }
export function validDebtPayment(data) { return validPayment(data, 'debtId'); }
