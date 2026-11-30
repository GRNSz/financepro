import Stripe from 'stripe';
import { config } from './config.js';

export function createStripeClient() {
  if (!config.stripeSecretKey) return null;
  return new Stripe(config.stripeSecretKey, { maxNetworkRetries: 2, timeout: 20_000 });
}
