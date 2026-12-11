import { Inject, Injectable } from '@nestjs/common';
import type Stripe from 'stripe';
import { FirebaseService } from '../firebase/firebase.service.js';
import { STRIPE } from './stripe.provider.js';

/** Assinatura encerrada: pode ser substituída por uma nova. */
const TERMINAL = new Set(['canceled', 'incomplete_expired']);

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
  constructor(
    private readonly firebase: FirebaseService,
    @Inject(STRIPE) private readonly stripe: Stripe,
  ) {}

  private async userExists(uid: string): Promise<boolean> {
    return (await this.firebase.db().collection('users').doc(uid).get()).exists;
  }

  /**
   * O Stripe não garante a ordem de entrega (e eventos do mesmo segundo empatam), então o evento é só um
   * aviso: o estado gravado é sempre o ATUAL, relido da API. Se a assinatura não existir mais, usa o payload.
   */
  private async currentState(sub: Stripe.Subscription): Promise<Stripe.Subscription> {
    try {
      return await this.stripe.subscriptions.retrieve(sub.id);
    } catch (e) {
      if ((e as { code?: string }).code === 'resource_missing') return sub;
      throw e; // erro transitório: o Stripe reenvia o evento
    }
  }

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
    if (!uid || !(await this.userExists(uid))) return this.record(event, null);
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
    // Sem usuário (ou conta já excluída): não recria assinatura órfã.
    if (!uid || !(await this.userExists(uid))) return this.record(event, null);
    const fresh = await this.currentState(sub);
    const record = subscriptionToRecord(fresh);
    if (event.type === 'customer.subscription.deleted' && fresh === sub) record.status = 'canceled';

    return this.record(event, async (tx, subRef) => {
      const ref = subRef(uid);
      const stored = (await tx.get(ref)).data();
      // Evento de OUTRA assinatura não sobrescreve a vigente, a menos que a vigente já tenha terminado.
      if (stored?.stripeSubscriptionId && stored.stripeSubscriptionId !== fresh.id && !TERMINAL.has(stored.status)) {
        return 'ignored';
      }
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
