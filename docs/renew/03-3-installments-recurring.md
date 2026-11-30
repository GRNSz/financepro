# Fase 3.3 — parcelas & recorrências

## Entregue

- Parcelas são divididas no servidor, em centavos inteiros, sem perder ou criar valor por arredondamento.
- Uma única operação idempotente cria todas as parcelas e identifica o grupo da compra.
- Recorrentes mantêm a próxima data de execução e são materializados pela API em transação.
- O endpoint de materialização é interno e exige segredo específico do Scheduler.

## Operação necessária

Antes do deploy, criar `INTERNAL_JOB_SECRET` no Secret Manager e configurar o Cloud Scheduler conforme [recurring-scheduler.md](../../infrastructure/cloudrun/recurring-scheduler.md). Sem esse job, novos recorrentes ficam programados, mas não geram lançamentos automaticamente.
