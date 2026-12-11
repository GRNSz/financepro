import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/configure-app.js';

describe('security baseline (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    process.env.ALLOWED_ORIGIN = 'https://app.example';
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication({ rawBody: true, bodyParser: false });
    configureApp(app, { allowedOrigin: 'https://app.example' });
    await app.init();
  });
  afterAll(async () => app.close());

  it('GET /health returns ok with security headers', async () => {
    const res = await request(app.getHttpServer()).get('/health').expect(200);
    expect(res.body).toEqual({ status: 'ok' });
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });

  it('serves under /api when a global prefix is configured', async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    const prefixed = mod.createNestApplication({ rawBody: true, bodyParser: false });
    configureApp(prefixed, { allowedOrigin: 'https://app.example', globalPrefix: 'api' });
    await prefixed.init();
    await request(prefixed.getHttpServer()).get('/api/health').expect(200);
    await request(prefixed.getHttpServer()).get('/health').expect(404);
    await prefixed.close();
  });

  it('does not allow a foreign origin via CORS', async () => {
    const res = await request(app.getHttpServer()).get('/health').set('Origin', 'https://evil.example');
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('rejects bodies over 100kb', async () => {
    await request(app.getHttpServer())
      .post('/health')
      .send({ big: 'x'.repeat(200 * 1024) })
      .expect(413);
  });

  it('rate limits after 100 requests per minute', async () => {
    let last = 200;
    for (let i = 0; i < 101; i++) {
      last = (await request(app.getHttpServer()).get('/health')).status;
    }
    expect(last).toBe(429);
  });
});
