# Fase 3.1 — núcleo financeiro inicial

## Entregue

- Visão geral com saldo registrado, entradas, saídas e últimos lançamentos.
- Fluxos de criação para contas, categorias e lançamentos.
- Navegação curta: início, lançamentos, contas, categorias e assinatura.
- Valores são enviados à API como centavos inteiros; a interface só formata moeda para leitura.
- A API valida que conta, categoria e cartão referenciados existem e pertencem ao mesmo UID.
- A API impede remover conta, cartão ou categoria com registros vinculados.

## Limites desta etapa

- Não há edição, exclusão, transferência, cartão de crédito, parcelas, recorrências ou modo offline ainda.
- O saldo é uma visão derivada do saldo inicial e dos lançamentos registrados; integrações bancárias não fazem parte desta etapa.

## Aceite manual

1. Criar uma conta.
2. Criar uma categoria de saída e outra de entrada.
3. Registrar um lançamento de cada tipo.
4. Confirmar que o resumo e as listas refletem os valores.
5. Tentar enviar uma categoria de entrada a um lançamento de saída pela API: deve falhar com `422 INVALID_REFERENCE`.
