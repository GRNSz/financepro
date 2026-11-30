import { identityHeaders } from './firebase.js';

const baseUrl = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');

function commandId() {
  return crypto.randomUUID().replaceAll('-', '');
}

function messageFor(response, payload) {
  return payload?.error?.message || `Não foi possível concluir a operação (${response.status}).`;
}

async function request(path, { method = 'GET', body, command = false, headers: extraHeaders = {} } = {}) {
  if (!baseUrl) throw new Error('A conexão segura ainda não foi configurada.');
  const headers = { ...(await identityHeaders()), Accept: 'application/json', ...extraHeaders };
  if (body) headers['Content-Type'] = 'application/json';
  if (command) headers['X-Command-Id'] = commandId();
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
    credentials: 'omit'
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok) throw new Error(messageFor(response, payload));
  return payload.data;
}

function safeStripeUrl(value, hosts) {
  const url = new URL(value);
  if (url.protocol !== 'https:' || !hosts.some((host) => url.hostname === host || url.hostname.endsWith(`.${host}`))) {
    throw new Error('O endereço de pagamento retornado não é confiável.');
  }
  return url.toString();
}

export const billingApi = Object.freeze({
  subscription: () => request('/v1/billing/subscription'),
  async checkout(plan, interval) {
    const { url } = await request('/v1/billing/checkout-sessions', { method: 'POST', body: { plan, interval }, command: true });
    return safeStripeUrl(url, ['stripe.com']);
  },
  async portal() {
    const { url } = await request('/v1/billing/portal-sessions', { method: 'POST', command: true });
    return safeStripeUrl(url, ['stripe.com']);
  }
});

export const financeApi = Object.freeze({
  async list(resource) {
    const data = await request(`/v1/finance/${encodeURIComponent(resource)}?pageSize=100`);
    return Array.isArray(data) ? data : [];
  },
  save(resource, id, data, revision) {
    return request(`/v1/finance/${encodeURIComponent(resource)}/${encodeURIComponent(id)}`, {
      method: 'PUT', body: { data }, command: true, ...(revision == null ? {} : { headers: { 'If-Match': String(revision) } })
    });
  },
  delete(resource, id, revision) {
    return request(`/v1/finance/${encodeURIComponent(resource)}/${encodeURIComponent(id)}`, {
      method: 'DELETE', command: true, headers: { 'If-Match': String(revision), 'X-Confirm-Action': 'delete' }
    });
  },
  installments(transaction, totalCents, installments) {
    return request('/v1/finance/installments', { method: 'POST', body: { transaction, totalCents, installments }, command: true });
  },
  materializeRecurrences() {
    return request('/v1/finance/recurring/materialize', { method: 'POST' });
  },
  cardPayment(cardId, accountId, amountCents, occurredOn, dueOn) {
    return request('/v1/finance/card-payments', { method: 'POST', body: { cardId, accountId, amountCents, occurredOn, dueOn }, command: true });
  },
  debtPayment(debtId, accountId, amountCents, occurredOn) {
    return request('/v1/finance/debt-payments', { method: 'POST', body: { debtId, accountId, amountCents, occurredOn }, command: true });
  },
  reconciliationAdjustment(reconciliationId) {
    return request('/v1/finance/reconciliation-adjustments', { method: 'POST', body: { reconciliationId }, command: true });
  }
});
