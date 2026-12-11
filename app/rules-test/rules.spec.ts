import { assertFails, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, deleteDoc, collection, getDocs } from 'firebase/firestore';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

let env: RulesTestEnvironment;

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-financepro',
    firestore: {
      host: '127.0.0.1',
      port: 8085,
      rules: readFileSync(resolve(__dirname, '../firestore.rules'), 'utf8'),
    },
  });
});
afterAll(async () => env.cleanup());

const paths = ['users/x', 'users/x/transactions/t1', 'subscriptions/x', 'stripe_events/e1', 'login_sessions/s1', 'anything/else'];
const contexts = [
  ['anonymous', () => env.unauthenticatedContext()],
  ['authenticated (same uid)', () => env.authenticatedContext('x')],
  ['authenticated (other uid)', () => env.authenticatedContext('y')],
] as const;

describe.each(contexts)('firestore rules — %s', (_name, ctx) => {
  it.each(paths)('denies read, write, delete on %s', async (path) => {
    const db = ctx().firestore();
    await assertFails(getDoc(doc(db, path)));
    await assertFails(setDoc(doc(db, path), { a: 1 }));
    await assertFails(deleteDoc(doc(db, path)));
  });

  it('denies listing collections (incl. login_sessions)', async () => {
    const db = ctx().firestore();
    for (const c of ['users', 'subscriptions', 'stripe_events', 'login_sessions']) {
      await assertFails(getDocs(collection(db, c)));
    }
  });
});
