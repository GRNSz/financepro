import { Injectable } from '@nestjs/common';
import { FirebaseService } from '../firebase/firebase.service.js';
import { LIMITS, type Limits, type Plan } from './limits.js';

@Injectable()
export class EntitlementService {
  /** Relógio injetável para testes. */
  now: () => number = () => Date.now();

  constructor(private readonly firebase: FirebaseService) {}

  async getPlan(uid: string): Promise<Plan> {
    const snap = await this.firebase.db().collection('subscriptions').doc(uid).get();
    if (!snap.exists) return 'free';
    const sub = snap.data() as { status?: string; currentPeriodEnd?: number };
    const active = sub.status === 'active' || sub.status === 'trialing';
    const inPeriod = typeof sub.currentPeriodEnd === 'number' && sub.currentPeriodEnd > this.now();
    return active && inPeriod ? 'premium' : 'free';
  }

  async limitsFor(uid: string): Promise<Limits> {
    return LIMITS[await this.getPlan(uid)];
  }
}
