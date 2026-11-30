# ADR-001: API como único acesso aos dados financeiros

## Status

Aceita — 2026-08-12.

## Contexto

A aplicação legada acessa o Firestore pelo navegador. Isso torna regras, estado de plano e validações de negócio parte da superfície exposta ao usuário.

## Decisão

A web PoupaFy só acessará dados financeiros através da API REST versionada no Cloud Run. A API valida token Firebase, UID, autorização, formato, limites de plano e conflito de revisão. A base Firestore v2 terá regras de negação total para clientes; SDK servidor acessa via IAM.

## Consequências

- Reduz IDOR, alteração de plano pelo cliente e bypass de regras.
- A API precisa de cobertura de testes, observabilidade, rate limiting e conta de serviço de menor privilégio.
- A aplicação legada só continuará até a migração; ela não recebe novas funcionalidades.
