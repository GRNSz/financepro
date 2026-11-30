import test from 'node:test';
import assert from 'node:assert/strict';
import { buildServer } from '../src/server.js';

test('health endpoint is available without an identity token', async (t) => {
  const server = buildServer();
  t.after(() => server.close());
  const response = await server.inject({ method: 'GET', url: '/healthz' });
  assert.equal(response.statusCode, 200);
  assert.deepEqual(response.json(), { status: 'ok', version: 'v1' });
  assert.equal(response.headers['x-content-type-options'], 'nosniff');
});

test('financial endpoints fail closed without an identity token', async (t) => {
  const server = buildServer();
  t.after(() => server.close());
  const response = await server.inject({ method: 'GET', url: '/v1/finance/transactions' });
  assert.equal(response.statusCode, 401);
  assert.equal(response.json().error.code, 'UNAUTHENTICATED');
});
