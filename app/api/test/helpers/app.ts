import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { UserThrottlerGuard } from '../../src/throttler.guard.js';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/configure-app.js';
import { FirebaseService } from '../../src/firebase/firebase.service.js';

process.env.GCLOUD_PROJECT ??= 'demo-financepro';

export const deletedAuthUsers: string[] = [];

/** Firestore real (emulador); só a verificação de token é falsa: "test-<uid>". */
class TestFirebaseService extends FirebaseService {
  override auth(): any {
    return {
      verifyIdToken: async (token: string) => {
        if (!token.startsWith('test-')) throw new Error('invalid token');
        return { uid: token.slice(5), email: `${token.slice(5)}@example.com` };
      },
      deleteUser: async (uid: string) => void deletedAuthUsers.push(uid),
    };
  }
}

export async function createTestApp(
  overrides: Array<[token: unknown, value: unknown]> = [],
  opts: { throttle?: boolean } = {},
): Promise<INestApplication> {
  const builder = Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(FirebaseService)
    .useValue(new TestFirebaseService())
    ;
  if (!opts.throttle) builder.overrideGuard(UserThrottlerGuard).useValue({ canActivate: () => true });
  for (const [token, value] of overrides) builder.overrideProvider(token as any).useValue(value);
  const mod = await builder.compile();
  const app = mod.createNestApplication({ rawBody: true, bodyParser: false });
  configureApp(app, { allowedOrigin: 'https://app.example' });
  await app.init();
  return app;
}

export const newUid = () => `u${randomUUID().replace(/-/g, '').slice(0, 12)}`;

export function as(app: INestApplication, uid: string) {
  const server = app.getHttpServer();
  const auth = { Authorization: `Bearer test-${uid}` };
  return {
    get: (url: string) => request(server).get(url).set(auth),
    post: (url: string, body?: object) => request(server).post(url).set(auth).send(body),
    patch: (url: string, body?: object) => request(server).patch(url).set(auth).send(body),
    delete: (url: string) => request(server).delete(url).set(auth),
  };
}

export function getDb(app: INestApplication) {
  return app.get(FirebaseService).db();
}
