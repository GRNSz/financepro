import { Injectable, Logger } from '@nestjs/common';
import type Stripe from 'stripe';
import { FirebaseService } from '../firebase/firebase.service.js';

export type WebhookResult = 'processed' | 'duplicate' | 'ignored';

export interface SubscriptionRecord {
  status: string;
  currentPeriodEnd: number; // epoch ms
  cancelAtPeriodEnd: boolean;
  stripeCustomerId: string;
  stripeSubscriptionId: string;
}

const idOf = (v: unknown): string => (typeof v === 'string' ? v : ((v as { id?: string } | null)?.id ?? ''));

/** Converte um objeto Subscription do Stripe no registro que guardamos (tolera as duas formas da API). */
export function subscriptionToRecord(sub: Stripe.Subscription): SubscriptionRecord {
  const raw = sub as unknown as {
    current_period_end?: number;
    items?: { data?: Array<{ current_period_end?: number }> };
  };
  const end = raw.current_period_end ?? raw.items?.data?.[0]?.current_period_end ?? 0;
  return {
    status: sub.status,
    currentPeriodEnd: end * 1000,
    cancelAtPeriodEnd: Boolean(sub.cancel_at_period_end),
    stripeCustomerId: idOf(sub.customer),
    stripeSubscriptionId: sub.id,
  };
}

@Injectable()
export class WebhookService {
  private readonly log = new Logger(WebhookService.name);

  constructor(private readonly firebase: FirebaseService) {}

  async handle(event: Stripe.Event): Promise<WebhookResult> {
    switch (event.type) {
      case 'checkout.session.completed':
        return this.onCheckoutCompleted(event);
      case 'customer.subscription.created':
      case 'customer.subscription.updated':
      case 'customer.subscription.deleted':
        return this.onSubscription(event);
      default:
        return 'ignored';
    }
  }

  /** Só guarda os IDs do Stripe. Premium nunca é concedido aqui: vem dos eventos de subscription. */
  private async onCheckoutCompleted(event: Stripe.Event): Promise<WebhookResult> {
    const session = event.data.object as Stripe.Checkout.Session;
    const uid = session.client_reference_id;
    if (!uid) return this.record(event, null);
    return this.record(event, (tx, subRef) => {
      tx.set(
        subRef(uid),
        { stripeCustomerId: idOf(session.customer), stripeSubscriptionId: idOf(session.subscription) },
        { merge: true },
      );
    });
  }

  private async onSubscription(event: Stripe.Event): Promise<WebhookResult> {
    const sub = event.data.object as Stripe.Subscription;
    const uid = (sub.metadata?.uid as string | undefined) ?? (await this.uidByCustomer(idOf(sub.customer)));
    if (!uid) return this.record(event, null);
    const record = subscriptionToRecord(sub);
    if (event.type === 'customer.subscription.deleted') record.status = 'canceled';

    return this.record(event, async (tx, subRef) => {
      const ref = subRef(uid);
      const current = await tx.get(ref);
      const last = (current.data()?.lastEventCreated as number | undefined) ?? 0;
      if (event.created < last) return 'ignored';
      tx.set(ref, { ...record, lastEventCreated: event.created }, { merge: true });
    });
  }

  private async uidByCustomer(customerId: string): Promise<string | null> {
    if (!customerId) return null;
    const snap = await this.firebase.db().collection('subscriptions').where('stripeCustomerId', '==', customerId).limit(1).get();
    return snap.empty ? null : snap.docs[0].id;
  }

  /**
   * Idempotência: o registro em stripe_events/{id} e a escrita da assinatura acontecem na MESMA transação.
   * `apply === null` significa "evento sem usuário identificável": registra e ignora.
   */
  private async record(
    event: Stripe.Event,
    apply:
      | null
      | ((
          tx: FirebaseFirestore.Transaction,
          subRef: (uid: string) => FirebaseFirestore.DocumentReference,
        ) => void | 'ignored' | Promise<void | 'ignored'>),
  ): Promise<WebhookResult> {
    const db = this.firebase.db();
    const eventRef = db.collection('stripe_events').doc(event.id);
    const subRef = (uid: string) => db.collection('subscriptions').doc(uid);
    return db.runTransaction(async (tx) => {
      if ((await tx.get(eventRef)).exists) return 'duplicate' as const;
      let outcome: WebhookResult = 'processed';
      if (apply === null) outcome = 'ignored';
      else if ((await apply(tx, subRef)) === 'ignored') outcome = 'ignored';
      tx.set(eventRef, { type: event.type, created: event.created, outcome, processedAt: Date.now() });
      return outcome;
    });
  }
}
