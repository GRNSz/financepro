# Agendador de recorrências

Configure o Cloud Scheduler para chamar `POST https://API_DOMAIN/_internal/recurring/materialize` uma vez por dia, após meia-noite no fuso `America/Sao_Paulo`.

- Envie o header `X-PoupaFy-Job-Secret` com o valor de `INTERNAL_JOB_SECRET` vindo do Secret Manager.
- A API compara o segredo em tempo constante e rejeita qualquer chamada sem ele.
- Mantenha o endpoint fora de documentação pública e nunca registre o header em logs.
- Monitore resposta não-2xx e atrasos do job; cada recorrência é conferida em transação para não criar duplicatas em chamadas sobrepostas.
