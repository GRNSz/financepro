# Staging Gratuito

O ambiente de demonstracao esta publicado em:

https://financeos-staging.web.app

Ele usa o projeto Firebase isolado `financeos-staging` e publica somente os
artefatos estaticos de `apps/web/dist`. O alias `staging` em [`.firebaserc`](../../.firebaserc)
evita usar o projeto padrao `financeos-d033a` por engano.

## Limites intencionais

Sem uma conta de billing ativa, este ambiente nao usa Cloud Run, Stripe, backups
gerenciados do Firestore, Cloud Scheduler ou alertas reais. O Firebase Auth nativo
com Email/Password esta ativo no plano gratuito; a configuracao publica fica em
[`apps/web/.env.staging`](../../apps/web/.env.staging). O frontend autentica usuarios,
mas a API financeira continua indisponivel ate existir um backend provisionado.
Nenhuma informacao de producao e enviada para este site.

## Publicacao repetivel

```sh
npm run build:staging --workspace=@poupafy/web
npx firebase-tools@latest deploy --only hosting --project financeos-staging --non-interactive
```

Valide o resultado sem autenticar usuarios:

```sh
curl -I https://financeos-staging.web.app
```

O ensaio inicial foi validado em 2026-08-13: a pagina e o bundle responderam
`200`, e o bundle continha o aviso de modo de demonstracao.
