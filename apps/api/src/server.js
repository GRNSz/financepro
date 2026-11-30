import Fastify from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import rawBody from 'fastify-raw-body';
import { fileURLToPath } from 'node:url';
import { assertProductionConfig, config } from './lib/config.js';
import { requireIdentity } from './lib/auth.js';
import { financeRoutes } from './routes/finance.js';
import { billingRoutes } from './routes/billing.js';
import { createStripeClient } from './lib/stripe.js';
import { internalRoutes } from './routes/internal.js';

export function buildServer({ stripe = createStripeClient(), authenticate = requireIdentity, billing } = {}) {
  const app = Fastify({
    logger: { level: config.environment === 'production' ? 'info' : 'debug', redact: ['req.headers.authorization', 'req.headers.x-firebase-appcheck', 'req.headers.x-poupafy-job-secret'] },
    bodyLimit: 256 * 1024,
    requestIdHeader: 'x-request-id'
  });
  app.decorateRequest('identity', null);

  app.register(cors, {
    origin(origin, callback) {
      if (!origin || config.allowedOrigins.includes(origin)) return callback(null, true);
      callback(new Error('Origin not allowed'), false);
    },
    credentials: false,
    methods: ['GET', 'PUT', 'DELETE', 'POST'],
    allowedHeaders: ['Authorization', 'Content-Type', 'If-Match', 'X-Command-Id', 'X-Firebase-AppCheck', 'X-Request-Id'],
    maxAge: 86400
  });
  app.register(helmet, {
    global: true,
    contentSecurityPolicy: false,
    crossOriginResourcePolicy: { policy: 'same-site' },
    referrerPolicy: { policy: 'no-referrer' },
    hsts: config.environment === 'production' ? { maxAge: 31536000, includeSubDomains: true, preload: true } : false
  });
  app.register(rateLimit, {
    global: true,
    max: 120,
    timeWindow: '1 minute',
    ban: 3,
    errorResponseBuilder: () => ({ error: { code: 'RATE_LIMITED', message: 'Muitas tentativas. Aguarde um instante.' } })
  });
  app.register(rawBody, { field: 'rawBody', global: false, encoding: false, runFirst: true });

  app.get('/healthz', async () => ({ status: 'ok', version: 'v1' }));
  app.addHook('onRequest', async (request, reply) => {
    const path = request.url.split('?')[0];
    if (path === '/healthz' || path === '/v1/stripe/webhook' || path === '/_internal/recurring/materialize') return;
    await authenticate(request, reply);
  });
  app.register(financeRoutes);
  app.register(billingRoutes, { stripe, ...billing });
  app.register(internalRoutes);

  app.setErrorHandler((error, request, reply) => {
    request.log.error({ err: error, requestId: request.id }, 'Request failed');
    if (reply.sent) return;
    if (error.validation) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Dados inválidos.' } });
    return reply.code(500).send({ error: { code: 'INTERNAL_ERROR', message: 'Não foi possível concluir a operação.' } });
  });
  return app;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  assertProductionConfig();
  const server = buildServer();
  server.listen({ port: config.port, host: '0.0.0.0' }).catch((error) => {
    server.log.error(error);
    process.exit(1);
  });
}
