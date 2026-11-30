# Operacao de Producao

Este runbook prepara a API em Cloud Run, o cliente publicado separadamente e o Firestore. Ele nao executa deploy nem cria segredos: essas acoes dependem do projeto Google Cloud e das credenciais da operacao.

## Contrato de configuracao

Use o arquivo [`.env.example`](../../.env.example) como lista completa. Em producao, a API valida essas regras antes de abrir a porta:

| Variavel | Origem | Regra |
| --- | --- | --- |
| `FIREBASE_PROJECT_ID` | Cloud Run | Projeto Firebase/Google Cloud de producao. |
| `ALLOWED_ORIGINS` e `APP_URL` | Cloud Run | Apenas HTTPS; `APP_URL` tambem deve constar nas origens permitidas. |
| `REQUIRE_APP_CHECK` | Cloud Run | Sempre `true`. |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | Secret Manager | Segredos distintos e versionados. |
| `STRIPE_PRICE_*` | Cloud Run | IDs ativos e corretos de todos os planos publicados. |
| `INTERNAL_JOB_SECRET` | Secret Manager | Minimo de 32 caracteres; exclusivo do Cloud Scheduler. |

O manifesto [`service.yaml`](../../infrastructure/cloudrun/service.yaml) e um template. Substitua `PROJECT_ID`, `PROJECT_NUMBER`, `APP_DOMAIN`, `IMAGE_URL` e os IDs `PRICE_*` antes de aplicar. Crie os tres segredos no Secret Manager e conceda `roles/secretmanager.secretAccessor` somente para a service account da API. A referencia fica fixada na versao `1`; para rotacionar, publique uma nova versao, atualize a referencia e implante uma nova revisao. O Cloud Run recomenda Secret Manager para esses valores e resolve variaveis de ambiente na inicializacao da instancia: https://cloud.google.com/run/docs/configuring/services/secrets

Antes de liberar a revisao, execute no ambiente que recebeu as variaveis:

```sh
npm run preflight:production --workspace=@poupafy/api
```

O comando nao exibe valores. A mesma verificacao ocorre no bootstrap do servidor, portanto uma revisao com configuracao incompleta falha em vez de atender trafego.

## Monitoramento e alertas

Mantenha o log estruturado do Cloud Run por pelo menos 30 dias e conecte os alertas a um canal que tenha responsavel de plantao. O endpoint publico `GET /healthz` e a sonda de inicializacao configurada no manifesto confirmam que a revisao abriu a aplicacao; ele nao deve conter dados de dependencias ou segredos.

Crie estes alertas no Cloud Monitoring:

- Taxa de respostas `5xx` da API acima de 1% por cinco minutos, com severidade alta.
- Latencia `p95` acima de 2 segundos por 10 minutos, com severidade media.
- Revisao sem instancias prontas, reinicios repetidos ou falha do health check, com severidade alta.
- Log `Stripe webhook processing failed` ou resposta nao-2xx de `/v1/stripe/webhook`, com severidade alta.
- Falha ou ausencia da execucao diaria do Cloud Scheduler de recorrencias, com severidade alta.
- Erros de quota/permissao do Firestore ou App Check rejeitado de forma anormal, com severidade media.

Registre em cada incidente o `requestId` informado pela API, a revisao do Cloud Run, horario com fuso e o ID do evento Stripe ou job, quando aplicavel. O Cloud Monitoring oferece metricas, uptime checks e alertas para Cloud Run: https://cloud.google.com/run/docs/monitoring

## Backup e recuperacao

Ative backups gerenciados do Firestore para o banco de producao antes da primeira liberacao. Configure uma agenda diaria com retencao de 14 semanas e, se a politica de recuperacao exigir uma janela adicional, uma agenda semanal tambem com 14 semanas. O Firestore permite no maximo uma agenda diaria e uma semanal; o horario exato de execucao nao e configuravel.

```sh
gcloud firestore backups schedules create \
  --database='(default)' \
  --recurrence=daily \
  --retention=14w
```

Confirme semanalmente que existe backup `READY` e realize um teste de restauracao trimestral em **novo banco/projeto de recuperacao**, nunca sobre o banco vivo. Valide regras, indices, leitura de uma conta de teste e o plano de corte antes de qualquer mudanca de dados. Backups do Firestore sao consistentes, incluem dados e indices, e a restauracao cria um novo banco: https://cloud.google.com/firestore/docs/backups

Para um incidente de dados:

1. Pause deploys e o job de recorrencias; preserve logs e IDs das requisicoes.
2. Escolha o ultimo backup consistente anterior ao incidente e restaure-o em banco novo.
3. Valide o banco restaurado com dados de teste e regras de acesso antes de apontar qualquer ambiente.
4. Decida o corte com uma janela de manutencao, ou exporte somente os registros necessarios para correcao assistida.
5. Registre causa, impacto e o teste de recuperacao no pos-incidente.

## Rollback

O deploy deve enviar inicialmente 0% do trafego para a nova revisao, executar o smoke test e so entao deslocar o trafego gradualmente. Em falha de aplicacao ou latencia, direcione o trafego de volta para a revisao anterior. Nao rode ajustes de conciliacao, importacoes ou migracoes manuais durante o rollback sem registrar os IDs afetados. Como os dados financeiros permanecem no Firestore, reverter uma imagem nao desfaz mudancas de dados; use o procedimento de recuperacao acima para esse caso.
