# Architecture Decision Records

Decisões duradouras da reconstrução PoupaFy. Uma ADR aceita só muda por uma nova ADR que a substitua.

| ADR | Decisão | Estado |
| --- | --- | --- |
| [001](./001-api-only.md) | API como único acesso aos dados financeiros | Aceita |
| [002](./002-firebase-authz.md) | Firebase Auth, App Check e autorização no servidor | Aceita |
| [003](./003-firestore-kms.md) | Firestore v2 com IAM, CMEK/KMS e menor privilégio | Aceita — provisionamento pendente |
| [004](./004-offline-queue.md) | Offline criptografado com fila idempotente | Aceita — implementação pendente |
| [005](./005-stripe-server-billing.md) | Stripe controlado exclusivamente no servidor | Aceita |
| [006](./006-migration-cutover.md) | Migração para v2 com corte direto e rollback controlado | Aceita — implementação pendente |
