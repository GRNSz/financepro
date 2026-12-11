import { Global, Module } from '@nestjs/common';
import { envProvider, stripeProvider } from './stripe.provider.js';

/** Cliente Stripe e Env compartilhados (Billing e exclusão de conta usam). */
@Global()
@Module({ providers: [envProvider, stripeProvider], exports: [envProvider, stripeProvider] })
export class StripeModule {}
