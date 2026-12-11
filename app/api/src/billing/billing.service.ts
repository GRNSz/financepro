import { ConflictException, Inject, Injectable, ServiceUnavailableException } from '@nestjs/common';
import type Stripe from 'stripe';
import type { Env } from '../config/env.js';
import { EntitlementService } from '../entitlement/entitlement.service.js';
import { FirebaseService } from '../firebase/firebase.service.js';
import type { AuthUser } from '../auth/current-user.decorator.js';
import { ENV, STRIPE } from './stripe.provider.js';

@Injectable()
export class BillingService {
  constructor(
    @Inject(STRIPE) private readonly stripe: Stripe,
    @Inject(ENV) private readonly env: Env,
    private readonly entitlement: EntitlementService,
    private readonly firebase: FirebaseService,
  ) {}

  private async customerId(uid: string): Promise<string | undefined> {
    const snap = await this.firebase.db().collection('subscriptions').doc(uid).get();
    return snap.data()?.stripeCustomerId as string | undefined;
  }

  async checkout(user: AuthUser, interval: 'month' | 'year'): Promise<{ url: string }> {
    if ((await this.entitlement.getPlan(user.uid)) === 'premium') {
      throw new ConflictException({ code: 'ALREADY_PREMIUM', message: 'Você já é Premium.' });
    }
    const existing = (await this.firebase.db().collection('subscriptions').doc(user.uid).get()).data();
    if (existing && ['past_due', 'unpaid'].includes(existing.status)) {
      // Ainda é uma assinatura viva (cobrança pendente): outra criaria cobrança em dobro.
      throw new ConflictException({ code: 'SUBSCRIPTION_EXISTS', message: 'Você já tem uma assinatura com pagamento pendente. Regularize em Gerenciar assinatura.' });
    }
    const price = interval === 'year' ? this.env.stripePriceYearly : this.env.stripePriceMonthly;
    if (!price) throw new ServiceUnavailableException('Assinatura indisponível no momento.');
    const customer = await this.customerId(user.uid);
    const session = await this.stripe.checkout.sessions.create({
      mode: 'subscription',
      line_items: [{ price, quantity: 1 }],
      client_reference_id: user.uid,
      ...(customer ? { customer } : user.email ? { customer_email: user.email } : {}),
      subscription_data: { metadata: { uid: user.uid } },
      success_url: `${this.env.appUrl}/ajustes/plano?checkout=success`,
      cancel_url: `${this.env.appUrl}/ajustes/plano?checkout=cancel`,
    });
    return { url: session.url! };
  }

  async portal(uid: string): Promise<{ url: string }> {
    const customer = await this.customerId(uid);
    if (!customer) throw new ConflictException({ code: 'NO_CUSTOMER', message: 'Nenhuma assinatura encontrada.' });
    const session = await this.stripe.billingPortal.sessions.create({
      customer,
      return_url: `${this.env.appUrl}/ajustes/plano`,
    });
    return { url: session.url };
  }
}
