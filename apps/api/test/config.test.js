import test from 'node:test';
import assert from 'node:assert/strict';
import { productionConfigIssues } from '../src/lib/config.js';

function productionConfig(overrides = {}) {
  return {
    environment: 'production',
    firebaseProjectId: 'poupafy-production',
    allowedOrigins: ['https://app.poupafy.example'],
    requireAppCheck: true,
    appUrl: 'https://app.poupafy.example',
    stripeSecretKey: 'sk_live_example',
    stripeWebhookSecret: 'whsec_example',
    internalJobSecret: 'a'.repeat(32),
    prices: {
      'plus:monthly': 'price_plus_monthly',
      'plus:yearly': 'price_plus_yearly',
      'pro:monthly': 'price_pro_monthly',
      'pro:yearly': 'price_pro_yearly'
    },
    ...overrides
  };
}

test('production configuration accepts the complete secure contract', () => {
  assert.deepEqual(productionConfigIssues(productionConfig()), []);
});

test('production configuration reports unsafe and missing operational values', () => {
  const issues = productionConfigIssues(productionConfig({
    firebaseProjectId: '',
    allowedOrigins: ['http://localhost:5173'],
    requireAppCheck: false,
    appUrl: 'http://app.poupafy.example',
    stripeSecretKey: '',
    stripeWebhookSecret: '',
    internalJobSecret: 'short',
    prices: {}
  }));

  assert.deepEqual(issues, [
    'FIREBASE_PROJECT_ID',
    'REQUIRE_APP_CHECK=true',
    'APP_URL deve usar HTTPS',
    'ALLOWED_ORIGINS deve conter somente origens HTTPS',
    'APP_URL deve estar presente em ALLOWED_ORIGINS',
    'STRIPE_SECRET_KEY',
    'STRIPE_WEBHOOK_SECRET',
    'STRIPE_PRICE_PLUS_MONTHLY',
    'STRIPE_PRICE_PLUS_YEARLY',
    'STRIPE_PRICE_PRO_MONTHLY',
    'STRIPE_PRICE_PRO_YEARLY',
    'INTERNAL_JOB_SECRET com ao menos 32 caracteres'
  ]);
});
