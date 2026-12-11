export interface Env {
  port: number;
  allowedOrigin: string;
  stripeSecretKey: string;
  stripeWebhookSecret: string;
  stripePriceMonthly: string;
  stripePriceYearly: string;
  appUrl: string;
}

const REQUIRED_IN_PROD = [
  'ALLOWED_ORIGIN',
  'APP_URL',
  'STRIPE_SECRET_KEY',
  'STRIPE_WEBHOOK_SECRET',
  'STRIPE_PRICE_MONTHLY',
  'STRIPE_PRICE_YEARLY',
] as const;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  if (source.NODE_ENV === 'production') {
    const missing = REQUIRED_IN_PROD.filter((k) => !source[k]);
    if (missing.length) {
      throw new Error(`Missing required env vars: ${missing.join(', ')}`);
    }
  }
  return {
    port: Number(source.PORT ?? 8080),
    allowedOrigin: source.ALLOWED_ORIGIN ?? 'http://localhost:4200',
    stripeSecretKey: source.STRIPE_SECRET_KEY ?? '',
    stripeWebhookSecret: source.STRIPE_WEBHOOK_SECRET ?? '',
    stripePriceMonthly: source.STRIPE_PRICE_MONTHLY ?? '',
    stripePriceYearly: source.STRIPE_PRICE_YEARLY ?? '',
    appUrl: source.APP_URL ?? 'http://localhost:4200',
  };
}
