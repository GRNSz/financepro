import { timingSafeEqual } from 'node:crypto';
import { config } from '../lib/config.js';
import { materializeRecurrences } from '../lib/finance-store.js';

function validSecret(value) {
  if (!config.internalJobSecret || typeof value !== 'string') return false;
  const expected = Buffer.from(config.internalJobSecret); const received = Buffer.from(value);
  return expected.length === received.length && timingSafeEqual(expected, received);
}

export async function internalRoutes(app) {
  app.post('/_internal/recurring/materialize', { config: { rateLimit: { max: 5, timeWindow: '1 minute' } } }, async (request, reply) => {
    if (!validSecret(request.headers['x-poupafy-job-secret'])) return reply.code(401).send({ error: { code: 'UNAUTHENTICATED', message: 'Não autorizado.' } });
    return reply.send(await materializeRecurrences());
  });
}
