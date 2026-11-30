# Fase 1.1 — fundação da API

## Limite de confiança

O navegador autentica a pessoa com Firebase Auth, mas não decide plano, UID de outro usuário, valor financeiro, permissão ou assinatura. Toda leitura e mutação financeira passa pela API no Cloud Run; o Firestore v2 usa regras de negação total para clientes e a conta de serviço recebe somente IAM necessário.

## Execução no ambiente

1. Criar uma base Firestore nomeada nova (`poupafy-v2`) com CMEK antes de sua primeira utilização. CMEK não pode ser habilitado depois.
2. Dar à identidade do Cloud Run apenas acesso ao banco v2 e ao Secret Manager necessário; não usar chaves JSON de service account.
3. Publicar `infrastructure/firebase/firestore-v2.rules` no momento do corte — não antes, pois a aplicação antiga ainda usa acesso direto.
4. Criar secrets do Stripe no Secret Manager e montá-los como variáveis no Cloud Run. O arquivo `.env` é somente local e nunca deve entrar no Git.

## Contrato inicial

- `GET /healthz` não requer sessão.
- `GET /v1/finance/:resource` e `GET /v1/finance/:resource/:id` exigem Firebase ID token válido.
- `PUT` e `DELETE` exigem `X-Command-Id`; a API guarda o recibo por 7 dias, impedindo repetição de fila offline.
- `If-Match` aplica controle otimista por revisão; conflito retorna `409` e o cliente deve pedir decisão da pessoa, nunca sobrescrever silenciosamente.
- Valores monetários são inteiros em centavos; IDs e campos aceitos possuem lista fechada.
