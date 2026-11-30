const bool = (value, fallback = false) => value == null ? fallback : value === 'true';
const requiredPrices = ['plus:monthly', 'plus:yearly', 'pro:monthly', 'pro:yearly'];

function origins(value, environment) {
  const result = (value || '').split(',').map((origin) => origin.trim()).filter(Boolean);
  if (environment === 'production' && result.includes('*')) {
    throw new Error('ALLOWED_ORIGINS must not contain * in production.');
  }
  return result;
}

const environment = process.env.NODE_ENV || 'development';

export const config = Object.freeze({
  environment,
  port: Number.parseInt(process.env.PORT || '8080', 10),
  firebaseProjectId: process.env.FIREBASE_PROJECT_ID,
  allowedOrigins: origins(process.env.ALLOWED_ORIGINS || 'http://localhost:5173', environment),
  requireAppCheck: bool(process.env.REQUIRE_APP_CHECK, false),
  appUrl: process.env.APP_URL || 'http://localhost:5173',
  stripeSecretKey: process.env.STRIPE_SECRET_KEY,
  stripeWebhookSecret: process.env.STRIPE_WEBHOOK_SECRET,
  internalJobSecret: process.env.INTERNAL_JOB_SECRET,
  prices: Object.freeze({
    'plus:monthly': process.env.STRIPE_PRICE_PLUS_MONTHLY,
    'plus:yearly': process.env.STRIPE_PRICE_PLUS_YEARLY,
    'pro:monthly': process.env.STRIPE_PRICE_PRO_MONTHLY,
    'pro:yearly': process.env.STRIPE_PRICE_PRO_YEARLY
  })
});

function secureUrl(value) {
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}

export function productionConfigIssues(candidate = config) {
  if (candidate.environment !== 'production') return [];

  const issues = [];
  if (!candidate.firebaseProjectId) issues.push('FIREBASE_PROJECT_ID');
  if (!candidate.requireAppCheck) issues.push('REQUIRE_APP_CHECK=true');
  if (!secureUrl(candidate.appUrl)) issues.push('APP_URL deve usar HTTPS');
  if (!candidate.allowedOrigins.length || candidate.allowedOrigins.some((origin) => !secureUrl(origin))) {
    issues.push('ALLOWED_ORIGINS deve conter somente origens HTTPS');
  }
  if (!candidate.allowedOrigins.includes(candidate.appUrl)) {
    issues.push('APP_URL deve estar presente em ALLOWED_ORIGINS');
  }
  if (!candidate.stripeSecretKey) issues.push('STRIPE_SECRET_KEY');
  if (!candidate.stripeWebhookSecret) issues.push('STRIPE_WEBHOOK_SECRET');
  for (const price of requiredPrices) {
    if (!candidate.prices?.[price]) issues.push(`STRIPE_PRICE_${price.replace(':', '_').toUpperCase()}`);
  }
  if (!candidate.internalJobSecret || candidate.internalJobSecret.length < 32) {
    issues.push('INTERNAL_JOB_SECRET com ao menos 32 caracteres');
  }
  return issues;
}

export function assertProductionConfig(candidate = config) {
  const issues = productionConfigIssues(candidate);
  if (issues.length) throw new Error(`Configura\u00e7\u00e3o de produ\u00e7\u00e3o inv\u00e1lida: ${issues.join(', ')}.`);
}

export function configuredPrice(plan, interval) {
  return config.prices[`${plan}:${interval}`] || null;
}

export function planForPrice(priceId) {
  const entry = Object.entries(config.prices).find(([, configuredId]) => configuredId === priceId);
  if (!entry) return null;
  const [plan, interval] = entry[0].split(':');
  return { plan, interval };
}
