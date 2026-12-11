import { Injectable } from '@nestjs/common';
import { FirebaseService } from '../firebase/firebase.service.js';
import { EntitlementService } from '../entitlement/entitlement.service.js';
import type { AuthUser } from '../auth/current-user.decorator.js';
import { DEFAULT_ACCOUNT_ID, DEFAULT_CATEGORIES } from './default-categories.js';

@Injectable()
export class MeService {
  constructor(
    private readonly firebase: FirebaseService,
    private readonly entitlement: EntitlementService,
  ) {}

  async getProfile(user: AuthUser) {
    await this.ensureUser(user);
    const plan = await this.entitlement.getPlan(user.uid);
    return {
      uid: user.uid,
      displayName: (await this.firebase.db().collection('users').doc(user.uid).get()).get('displayName'),
      currency: 'BRL' as const,
      plan,
      limits: await this.entitlement.limitsFor(user.uid),
    };
  }

  /** Idempotente: IDs determinísticos + transação; chamadas concorrentes não duplicam nada. */
  private async ensureUser(user: AuthUser): Promise<void> {
    const db = this.firebase.db();
    const userRef = db.collection('users').doc(user.uid);
    await db.runTransaction(async (tx) => {
      if ((await tx.get(userRef)).exists) return;
      tx.set(userRef, {
        displayName: user.name ?? user.email?.split('@')[0] ?? 'Você',
        currency: 'BRL',
        createdAt: Date.now(),
      });
      for (const { id, ...cat } of DEFAULT_CATEGORIES) {
        tx.set(userRef.collection('categories').doc(id), cat);
      }
      tx.set(userRef.collection('accounts').doc(DEFAULT_ACCOUNT_ID), {
        name: 'Carteira',
        initialBalanceCents: 0,
        archived: false,
      });
    });
  }

  async deleteAccount(uid: string): Promise<void> {
    const db = this.firebase.db();
    await db.recursiveDelete(db.collection('users').doc(uid));
    await db.collection('subscriptions').doc(uid).delete();
    await this.firebase.auth().deleteUser(uid);
  }
}
