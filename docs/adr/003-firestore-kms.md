# ADR-003: Firestore v2 com IAM, CMEK/KMS e menor privilégio

## Status

Aceita — 2026-08-12. Provisionamento pendente.

## Contexto

Dados financeiros exigem separação da base legada, criptografia em repouso e controle de acesso operacional auditável.

## Decisão

Criar uma base Firestore nomeada `poupafy-v2` antes do uso, protegida por CMEK do Cloud KMS quando a disponibilidade do projeto/região for confirmada. A identidade do Cloud Run receberá somente os papéis necessários nessa base e leitura de secrets específicos no Secret Manager. Chaves de conta de serviço JSON são proibidas em produção.

## Consequências

- CMEK deve ser decidido antes de criar a base; não é habilitável depois.
- Política de rotação, recuperação e indisponibilidade da chave faz parte do runbook de produção.
- Caso CMEK não esteja disponível, o lançamento fica bloqueado até uma ADR substituta aprovar um controle equivalente; não haverá downgrade silencioso.
