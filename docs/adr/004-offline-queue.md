# ADR-004: Offline criptografado com fila idempotente

## Status

Aceita — 2026-08-12. Implementação pendente.

## Contexto

Usuários podem ficar sem conexão, mas dados financeiros não devem ser armazenados em `localStorage`, Cache Storage ou sincronizados sem proteção contra repetição e conflito.

## Decisão

O shell PWA poderá ser cacheado. Dados financeiros e fila de comandos ficarão somente em IndexedDB cifrado com AES-GCM, com chave local derivada por Argon2id de segredo escolhido pela pessoa. Cada comando terá ID, revisão-base e validade; a API guarda recibos idempotentes e retorna `409` para conflito. Cobrança, exportação sensível e exclusão de conta exigem conexão.

## Consequências

- A interface deve mostrar pendências e pedir decisão explícita em conflitos.
- Nenhuma gravação usará “last write wins” silencioso.
- XSS ou dispositivo desbloqueado ainda são risco residual; CSP, Trusted Types e bloqueio de sessão reduzem, mas não eliminam esse risco.
