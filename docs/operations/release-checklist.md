# Checklist de Release

Preencha este checklist para cada liberacao. Nenhum item deve depender de segredo colado em ticket, log ou repositorio.

## Antes do deploy

- [ ] Pull request revisado e workflow `Verify` aprovado.
- [ ] `npm run verify:release` executado na revisao candidata.
- [ ] `npm audit --omit=dev` revisado; qualquer vulnerabilidade moderada sem correcao direta possui risco aceito e plano de atualizacao.
- [ ] `npm run preflight:production --workspace=@poupafy/api` executado com as variaveis de producao.
- [ ] `APP_URL`, `ALLOWED_ORIGINS` e configuracao do Firebase/App Check conferidos para o dominio final.
- [ ] Segredos no Secret Manager existem, estao na versao prevista e a service account da API possui somente o acesso necessario.
- [ ] IDs de preco e endpoint Stripe estao em modo live e o webhook aponta para `https://API_DOMAIN/v1/stripe/webhook`.
- [ ] Cloud Scheduler tem o segredo atualizado, horario `America/Sao_Paulo` e alerta para resposta nao-2xx.
- [ ] Backup diario do Firestore esta ativo e ha pelo menos um backup `READY` verificado.
- [ ] Revisao anterior, janela de rollback e responsavel pelo acompanhamento foram registrados.

## Liberacao e smoke test

- [ ] Nova revisao implantada sem trafego inicial e com a sonda `/healthz` aprovada.
- [ ] `GET /healthz` respondeu `200` no dominio da API.
- [ ] Login, leitura do dashboard, criacao de um lancamento de teste e exclusao confirmada foram verificados com conta de homologacao.
- [ ] Fluxo de checkout e um webhook Stripe de teste/live controlado foram confirmados conforme o ambiente.
- [ ] Job de recorrencias foi observado sem duplicidade e sem expor seu header secreto.
- [ ] Trafego foi aumentado gradualmente; erros `5xx`, p95 e logs foram acompanhados durante 30 minutos.

## Depois do deploy

- [ ] Nenhum alerta de severidade alta permaneceu aberto.
- [ ] A versao, horario, responsavel e link da revisao foram registrados.
- [ ] Problemas, rollback ou tarefas pendentes foram registrados com impacto e proximo responsavel.

## Excecao de staging gratuito

Quando a conta de billing nao estiver ativa, publique somente `hosting` no projeto
`financeos-staging`, seguindo [o guia de staging](staging-hosting.md). Nao habilite
login, dados financeiros, Stripe ou dados de producao nesse ambiente.
