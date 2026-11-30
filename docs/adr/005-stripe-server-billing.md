# ADR-005: Stripe controlado exclusivamente no servidor

## Status

Aceita — 2026-08-12.

## Contexto

Preço, assinatura e confirmação de pagamento são decisões de negócio e não podem ser controladas pela URL, cache ou estado do navegador.

## Decisão

Somente a API cria Checkout e Customer Portal. IDs de preço vêm do Secret Manager; o UID autenticado é associado à sessão e à assinatura no servidor. O webhook Stripe recebe corpo bruto, verifica `Stripe-Signature`, é idempotente por `event.id` e não deixa eventos antigos sobrescreverem estado recente. Somente `active` e `trialing` concedem benefícios pagos.

## Consequências

- Retorno visual do Checkout não altera acesso; o webhook confirmado é a fonte de verdade.
- Quatro preços (Plus/Pro mensal/anual), Portal e endpoint de webhook ainda precisam ser configurados na conta Stripe antes do go-live.
- Segredos Stripe nunca entram na web, Git ou logs.
