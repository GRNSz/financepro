# FinancePro v2

App de gestão financeira simples: entrar e lançar gastos. Angular + NestJS + Firebase.

```
Angular (Firebase Hosting) ──/api/**──► NestJS (Cloud Run) ──Admin SDK──► Firestore (regras: deny all)
```

- `api/` — NestJS. Valida o ID token do Firebase em toda rota (exceto `/api/health` e o webhook do Stripe).
- `web/` — Angular 22 (standalone, signals). Só usa o Firebase Auth; **nunca** acessa o Firestore.
- `firestore.rules` — nega tudo. `firebase.json` — Hosting, rewrite `/api/**` → Cloud Run e headers de segurança.

## Rodar localmente
```bash
cd app && npm ci && npm --prefix api ci && npm --prefix web ci
npm run emulators                 # Firestore emulator (porta 8085)
cd api && FIRESTORE_EMULATOR_HOST=127.0.0.1:8085 GCLOUD_PROJECT=demo-financepro PORT=8080 npm run start:dev
cd web && npx ng serve            # http://localhost:4200 (usa environment.development: API em :8080/api)
```
O login usa o Firebase Auth real do projeto.

## Testes
```bash
cd app/api && npx vitest run      # unitários
cd app && npm run test:api:e2e    # API contra o emulador do Firestore
cd app && npm run test:rules      # regras do Firestore
cd app/web && npx ng test --watch=false
```

## Variáveis da API (produção — a API se recusa a subir se faltar alguma)
`ALLOWED_ORIGIN`, `APP_URL`, `STRIPE_PRICE_MONTHLY`, `STRIPE_PRICE_YEARLY` (variáveis) e
`STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` (Secret Manager: `stripe-secret-key`, `stripe-webhook-secret`).

## Virada (passos manuais, uma única vez)
1. **Stripe:** rotacionar a chave secreta e o segredo do webhook antigos; criar o produto Premium com dois preços (mensal e anual).
2. **Secret Manager:** criar `stripe-secret-key` e `stripe-webhook-secret`.
3. **GitHub:** secrets `GCP_WORKLOAD_IDENTITY_PROVIDER`, `GCP_SERVICE_ACCOUNT`; variables `APP_ORIGIN`, `STRIPE_PRICE_MONTHLY`, `STRIPE_PRICE_YEARLY`.
4. **Stripe:** apontar o webhook para `https://<domínio>/api/billing/webhook` com os eventos `checkout.session.completed` e `customer.subscription.created|updated|deleted`.
5. Fazer o deploy (merge em `main`) e conferir: sem token `/api/me` → 401; Firestore direto pelo SDK → permissão negada; checkout de teste libera o Premium **somente** via webhook.
6. Só depois remover o código antigo (`src/`, `android-app`, `win-app`, `apps`, `api/`, `functions/`, etc.).
