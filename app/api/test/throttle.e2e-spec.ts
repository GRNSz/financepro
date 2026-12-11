import type { INestApplication } from '@nestjs/common';
import { as, createTestApp, newUid } from './helpers/app.js';

describe('rate limit is per authenticated user (e2e)', () => {
  let app: INestApplication;
  beforeAll(async () => (app = await createTestApp([], { throttle: true })));
  afterAll(async () => app.close());

  it("one user exhausting their quota does not throttle another user", async () => {
    const heavy = as(app, newUid());
    const other = as(app, newUid());
    let last = 200;
    for (let i = 0; i < 101; i++) last = (await heavy.get('/accounts')).status;
    expect(last).toBe(429);
    await other.get('/accounts').expect(200);
  });
});
