# ADR-006: Migração para v2 com corte direto e rollback controlado

## Status

Aceita — 2026-08-12. Implementação pendente.

## Contexto

Serão preservados usuários, dados financeiros e assinaturas. A reescrita não pode misturar o novo modelo com permissões e caches inseguros do legado.

## Decisão

Migrar para a base v2 mantendo os UIDs do Firebase Auth. Executar inventário, backup verificável, duas simulações e reconciliação Stripe antes de uma janela de manutenção de até 2 horas. No corte: congelar escrita legada, migrar delta, validar contagens/somas/assinaturas, publicar v2 e habilitar escrita. A aplicação legada permanecerá somente leitura por 90 dias para suporte à migração de dados locais cifrados por senha.

## Consequências

- Não haverá dual-write permanente.
- Caches, PINs, permissões privilegiadas no cliente e estado local de plano não migram.
- Antes de habilitar escrita v2, rollback restaura Hosting e regras legadas. Depois disso, rollback ocorre dentro da pilha v2, usando backup e replay; nunca se volta silenciosamente ao esquema antigo.
