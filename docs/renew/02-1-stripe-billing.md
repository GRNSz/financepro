# Fase 2.1 — Stripe no servidor

## Implementado

- A API cria sessões de Checkout para `plus` e `pro`; o preço vem exclusivamente das variáveis `STRIPE_PRICE_*` no servidor.
- O UID autenticado é gravado em `client_reference_id` e nos metadados da assinatura. O navegador não envia UID, preço ou estado de assinatura.
- O Portal do Cliente é gerado apenas para o `stripeCustomerId` que pertence ao UID autenticado.
- O webhook usa bytes brutos e `Stripe-Signature`; somente eventos assinados podem alterar a assinatura.
- Cada `event.id` é processado uma única vez no Firestore. Eventos antigos não sobrescrevem um estado mais novo.
- Planos pagos só liberam recursos quando o servidor recebe estado `active` ou `trialing`. Redirecionar de volta do Checkout nunca libera um plano.

## Configuração necessária antes de produção

1. Criar quatro preços recorrentes no Stripe: Plus mensal/anual e Pro mensal/anual. Copiar apenas seus `price_...` para os quatro secrets `STRIPE_PRICE_*`.
2. Criar e configurar o Customer Portal no Stripe para permitir troca/cancelamento conforme a política comercial.
3. Criar o endpoint `https://API_DOMAIN/v1/stripe/webhook`, assinar os eventos abaixo e salvar o `whsec_...` como `STRIPE_WEBHOOK_SECRET` no Secret Manager:
   - `checkout.session.completed`
   - `checkout.session.async_payment_succeeded`
   - `customer.subscription.created`
   - `customer.subscription.updated`
   - `customer.subscription.deleted`
   - `invoice.paid`
   - `invoice.payment_failed`
4. Testar no modo de teste com Stripe CLI e depois repetir no ambiente ativo com o segredo distinto de produção.

## Regra operacional

Não defina `STRIPE_SECRET_KEY` ou `STRIPE_WEBHOOK_SECRET` no frontend, repositório, logs ou arquivo Firebase Hosting. Em Cloud Run, eles devem vir de Secret Manager e o acesso deve ser exclusivo da identidade do serviço da API.
