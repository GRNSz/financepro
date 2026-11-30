import { validCardPayment, validDebtPayment, validDocumentId, validInstallmentPlan, validResourceData, validResourceType } from '../lib/validation.js';
import { canCreate, canDeleteResource, createCardPayment, createDebtPayment, createInstallmentTransactions, deleteResource, executeCommand, getResource, listResources, materializeUserRecurrences, putResource, resolveAccountReconciliation, validateOwnedReferences } from '../lib/finance-store.js';

const commandId = /^[a-zA-Z0-9_-]{16,128}$/;
const mutationSchema = {
  type: 'object',
  required: ['data'],
  additionalProperties: false,
  properties: { data: { type: 'object' } }
};
const reconciliationAdjustmentSchema = {
  type: 'object', required: ['reconciliationId'], additionalProperties: false,
  properties: { reconciliationId: { type: 'string' } }
};

function malformed(reply, message = 'Dados inválidos.') {
  return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message } });
}

function currentRevision(request) {
  const value = request.headers['if-match'];
  return value == null ? null : String(value).replaceAll('"', '');
}

async function requireCommandId(request, reply) {
  const value = request.headers['x-command-id'];
  if (typeof value !== 'string' || !commandId.test(value)) {
    return malformed(reply, 'Identificador de operação inválido.');
  }
  request.commandId = value;
}

async function requireDeleteConfirmation(request, reply) {
  if (request.headers['x-confirm-action'] !== 'delete' || currentRevision(request) == null) {
    return reply.code(428).send({ error: { code: 'DELETE_CONFIRMATION_REQUIRED', message: 'Confirme a exclusão e atualize o item antes de removê-lo.' } });
  }
}

function paymentFailure(reply, error) {
  if (error.code === 'PAYMENT_TARGET_NOT_FOUND') return reply.code(404).send({ error: { code: 'NOT_FOUND', message: 'O item a pagar não foi encontrado.' } });
  if (['INVALID_CARD_INVOICE', 'PAYMENT_AMOUNT_EXCEEDS_BALANCE'].includes(error.code)) return reply.code(422).send({ error: { code: 'INVALID_PAYMENT', message: 'O valor informado é maior que o saldo em aberto.' } });
  throw error;
}

export async function financeRoutes(app) {
  app.post('/v1/finance/recurring/materialize', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (request, reply) => {
    return reply.send({ data: await materializeUserRecurrences(request.identity.uid) });
  });
  app.post('/v1/finance/card-payments', { preHandler: requireCommandId }, async (request, reply) => {
    if (!validCardPayment(request.body)) return malformed(reply);
    if (!(await validateOwnedReferences(request.identity.uid, 'transactions', { direction: 'expense', accountId: request.body.accountId }))) {
      return reply.code(422).send({ error: { code: 'INVALID_REFERENCE', message: 'Escolha uma conta existente.' } });
    }
    try {
      const result = await createCardPayment({ uid: request.identity.uid, commandId: request.commandId, payment: request.body });
      return reply.code(result.replay ? 200 : 201).send(result);
    } catch (error) { return paymentFailure(reply, error); }
  });
  app.post('/v1/finance/debt-payments', { preHandler: requireCommandId }, async (request, reply) => {
    if (!validDebtPayment(request.body)) return malformed(reply);
    if (!(await validateOwnedReferences(request.identity.uid, 'transactions', { direction: 'expense', accountId: request.body.accountId }))) {
      return reply.code(422).send({ error: { code: 'INVALID_REFERENCE', message: 'Escolha uma conta existente.' } });
    }
    try {
      const result = await createDebtPayment({ uid: request.identity.uid, commandId: request.commandId, payment: request.body });
      return reply.code(result.replay ? 200 : 201).send(result);
    } catch (error) { return paymentFailure(reply, error); }
  });
  app.post('/v1/finance/installments', { preHandler: requireCommandId }, async (request, reply) => {
    if (!validInstallmentPlan(request.body)) return malformed(reply);
    const { transaction, totalCents, installments } = request.body;
    const validated = { ...transaction, amountCents: totalCents };
    if (!(await validateOwnedReferences(request.identity.uid, 'transactions', validated))) {
      return reply.code(422).send({ error: { code: 'INVALID_REFERENCE', message: 'Escolha uma conta, cartão ou categoria existente.' } });
    }
    const result = await createInstallmentTransactions({ uid: request.identity.uid, commandId: request.commandId, transaction, totalCents, installments });
    return reply.code(result.replay ? 200 : 201).send(result);
  });
  app.post('/v1/finance/reconciliation-adjustments', { preHandler: requireCommandId, schema: { body: reconciliationAdjustmentSchema } }, async (request, reply) => {
    if (!validDocumentId(request.body?.reconciliationId)) return malformed(reply);
    try {
      const result = await resolveAccountReconciliation({ uid: request.identity.uid, commandId: request.commandId, reconciliationId: request.body.reconciliationId });
      return reply.code(result.replay ? 200 : 201).send(result);
    } catch (error) {
      if (error.code === 'RECONCILIATION_NOT_FOUND') return reply.code(404).send({ error: { code: 'NOT_FOUND', message: 'A conferência não foi encontrada.' } });
      if (error.code === 'RECONCILIATION_TARGET_NOT_FOUND') return reply.code(422).send({ error: { code: 'INVALID_REFERENCE', message: 'A conta desta conferência não está mais disponível.' } });
      if (error.code === 'RECONCILIATION_REVIEW_REQUIRED') return reply.code(422).send({ error: { code: 'REVIEW_REQUIRED', message: 'Revise divergências de fatura diretamente nos lançamentos.' } });
      if (error.code === 'RECONCILIATION_NOT_ACTIONABLE') return reply.code(422).send({ error: { code: 'NOT_ACTIONABLE', message: 'Esta divergência já foi resolvida ou não precisa de ajuste.' } });
      throw error;
    }
  });
  app.get('/v1/finance/:resource', async (request, reply) => {
    const { resource } = request.params;
    if (!validResourceType(resource)) return reply.code(404).send({ error: { code: 'NOT_FOUND', message: 'Recurso não encontrado.' } });
    const requestedSize = Number(request.query?.pageSize || 30);
    const pageSize = Math.max(1, Math.min(100, Number.isSafeInteger(requestedSize) ? requestedSize : 30));
    const result = await listResources(request.identity.uid, resource, pageSize, request.query?.cursor);
    return reply.send({ data: result.items, meta: { nextCursor: result.cursor } });
  });

  app.get('/v1/finance/:resource/:id', async (request, reply) => {
    const { resource, id } = request.params;
    if (!validResourceType(resource) || !validDocumentId(id)) return malformed(reply);
    const data = await getResource(request.identity.uid, resource, id);
    if (!data) return reply.code(404).send({ error: { code: 'NOT_FOUND', message: 'Item não encontrado.' } });
    return reply.header('ETag', `"${data.revision}"`).send({ data });
  });

  app.put('/v1/finance/:resource/:id', { preHandler: requireCommandId, schema: { body: mutationSchema } }, async (request, reply) => {
    const { resource, id } = request.params;
    if (!validResourceType(resource) || !validDocumentId(id) || !validResourceData(resource, request.body.data)) return malformed(reply);
    if (!(await validateOwnedReferences(request.identity.uid, resource, request.body.data))) {
      return reply.code(422).send({ error: { code: 'INVALID_REFERENCE', message: 'Escolha uma conta, cartão ou categoria existente.' } });
    }
    const existing = await getResource(request.identity.uid, resource, id);
    if (!existing && !(await canCreate(request.identity.uid, resource))) {
      return reply.code(403).send({ error: { code: 'PLAN_LIMIT_REACHED', message: 'O limite do seu plano foi atingido.' } });
    }
    try {
      const result = await executeCommand({
        uid: request.identity.uid,
        commandId: request.commandId,
        operation: async () => ({ data: await putResource({ uid: request.identity.uid, resource, id, data: request.body.data, ifMatch: currentRevision(request) }) })
      });
      return reply.code(result.replay ? 200 : existing ? 200 : 201).header('ETag', `"${result.data.revision}"`).send(result);
    } catch (error) {
      if (error.code === 'CONFLICT') return reply.code(409).send({ error: { code: 'CONFLICT', message: 'Este item foi alterado em outro dispositivo. Atualize antes de salvar.' } });
      throw error;
    }
  });

  app.delete('/v1/finance/:resource/:id', { preHandler: [requireCommandId, requireDeleteConfirmation] }, async (request, reply) => {
    const { resource, id } = request.params;
    if (!validResourceType(resource) || !validDocumentId(id)) return malformed(reply);
    if (!(await canDeleteResource(request.identity.uid, resource, id))) {
      return reply.code(409).send({ error: { code: 'RESOURCE_IN_USE', message: 'Este item possui lançamentos vinculados e não pode ser removido.' } });
    }
    try {
      const result = await executeCommand({
        uid: request.identity.uid,
        commandId: request.commandId,
        operation: async () => ({ data: await deleteResource({ uid: request.identity.uid, resource, id, ifMatch: currentRevision(request) }) })
      });
      return reply.send(result);
    } catch (error) {
      if (error.code === 'CONFLICT') return reply.code(409).send({ error: { code: 'CONFLICT', message: 'Este item foi alterado em outro dispositivo. Atualize antes de salvar.' } });
      throw error;
    }
  });
}
