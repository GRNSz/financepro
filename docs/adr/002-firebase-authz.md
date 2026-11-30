# ADR-002: Firebase Auth, App Check e autorização no servidor

## Status

Aceita — 2026-08-12.

## Contexto

O PoupaFy precisa de login por Google e e-mail/senha, com proteção adicional para a API e operações sensíveis.

## Decisão

Firebase Auth será o provedor de identidade. A API verificará cada ID token no Admin SDK, inclusive revogação, e obterá o UID apenas do token. App Check será exigido em produção como sinal de integridade do aplicativo, nunca como substituto de autenticação ou autorização. Ações críticas usarão reautenticação/MFA TOTP conforme a fase de segurança.

## Consequências

- O cliente não envia UID, plano, permissão ou papel como autoridade.
- CORS aceita somente origens configuradas; tokens e App Check não entram em logs.
- O upgrade para Identity Platform e a configuração TOTP continuam como pré-requisito antes da liberação de ações críticas.
