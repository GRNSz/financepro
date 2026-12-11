import type { Provider } from '@nestjs/common';
import Stripe from 'stripe';
import { loadEnv } from '../config/env.js';

export const STRIPE = 'STRIPE';
export const ENV = 'ENV';

export const envProvider: Provider = { provide: ENV, useFactory: () => loadEnv() };

export const stripeProvider: Provider = {
  provide: STRIPE,
  useFactory: () => new Stripe(loadEnv().stripeSecretKey || 'sk_test_placeholder'),
};
