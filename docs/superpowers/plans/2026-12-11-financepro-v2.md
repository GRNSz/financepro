# FinancePro v2 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Reconstruir o FinancePro como app web simples de gestão financeira (NestJS + Angular + Firebase), seguro por padrão, com assinatura Stripe discreta.

**Architecture:** Angular no Firebase Hosting; `/api/**` reescrito para NestJS no Cloud Run; a API valida o ID token do Firebase Auth e é a única a acessar o Firestore (Admin SDK). Regras do Firestore: `deny all`. Direito de assinante vem só do webhook do Stripe.

**Tech Stack:** Node 20, NestJS 10, Angular 18 (standalone, signals), Firebase Auth/Firestore/Hosting, firebase-admin, Stripe SDK, class-validator, helmet, @nestjs/throttler, Jest, Firebase Emulator Suite, Docker, GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-12-11-rebuild-design.md`

## Global Constraints

- Todo o código novo em `app/` (`app/api`, `app/web`); código antigo intocado até a virada (Task 15).
- Valores monetários sempre em **centavos inteiros** (`amountCents`); datas como string `YYYY-MM-DD`.
- `uid` vem **sempre** do token verificado, nunca do corpo/URL.
- `ValidationPipe` global com `whitelist: true`, `forbidNonWhitelisted: true`, `transform: true`.
- `firestore.rules`: `allow read, write: if false` em tudo.
- Sem segredo no front nem no git; segredos via variáveis de ambiente / Secret Manager.
- Sem e-mails fixos de admin/presente; sem ativação de plano por parâmetro de URL.
- Plano grátis: lançamentos ilimitados, até **2 contas ativas**, histórico de **12 meses**, sem CSV. Premium: sem esses limites.
- Cloud Run em `southamerica-east1`; projeto Firebase `financeos-d033a`; domínio do Hosting atual mantido.
- Design: mobile-first, clean, contraste AA, alvos de toque ≥ 44px, receita/despesa por cor **e** sinal/ícone, navegação inferior com 3 itens (Início, Lançamentos, Ajustes). Sem popup de venda; Premium só em Ajustes → Plano e como mensagem curta e dispensável ao atingir um limite.
- Fora de escopo: IA, OCR, gamificação, OFX, PDF, câmbio, tags, metas, Android, Windows, Docker/Caddy antigos, modo escuro.

## Review Focus

1. Valor inválido (0, negativo, decimal, `"abc"`, acima do teto) e data impossível (`2026-02-30`) → 400, nunca gravar.
2. IDOR: usar `accountId`/`categoryId` de outro usuário, ou ler/editar/apagar lançamento alheio → 404; nada vaza.
3. Webhook Stripe: assinatura inválida → 400; evento duplicado → ignorado; evento antigo chegando depois de um novo não regride o estado.
4. Exportação CSV: nota começando com `=`, `+`, `-`, `@` não vira fórmula na planilha.
5. Downgrade: assinatura expirada com mais de 2 contas → contas existentes continuam; criar nova é bloqueado. Categoria/conta com lançamentos não é apagada em silêncio (categoria → 409; conta → arquivada).

---

### Task 1: Scaffold da API (NestJS) com baseline de segurança

**Files:**
- Create: `app/api/` (via Nest CLI), `app/api/src/main.ts`, `app/api/src/app.module.ts`, `app/api/src/config/env.ts`, `app/api/src/health/health.controller.ts`
- Test: `app/api/test/security-baseline.e2e-spec.ts`

**Interfaces:**
- Produces: `loadEnv(): Env` com `{ port, allowedOrigin, stripeSecretKey, stripeWebhookSecret, stripePriceMonthly, stripePriceYearly, appUrl }` (lança erro se faltar variável em produção); `configureApp(app: INestApplication): void` (helmet, CORS só `allowedOrigin`, ValidationPipe, limite de body 100kb, throttler 100 req/min/IP) usada por `main.ts` e pelos testes.

- [ ] **Step 1:** Criar branch `rebuild-v2` a partir de `main` (`git switch -c rebuild-v2 main`; as alterações não commitadas da branch atual não entram) e gerar o projeto com `npx @nestjs/cli new api --package-manager npm --skip-git` dentro de `app/`.
- [ ] **Step 2: Teste falhando** `security-baseline.e2e-spec.ts`: `GET /health` → 200 `{status:'ok'}` e header `x-content-type-options: nosniff`; requisição com `Origin: https://evil.example` não recebe `access-control-allow-origin`; `POST /health` com body de 200kb → 413; 101 requisições seguidas em 1 minuto → a última 429.
- [ ] **Step 3:** Rodar `npm run test:e2e` em `app/api`; esperado FAIL.
- [ ] **Step 4:** Implementar `configureApp`, `loadEnv`, `HealthController` e ligar em `main.ts` (`NestFactory.create(AppModule, { rawBody: true })`, porta de `PORT`).
- [ ] **Step 5:** Rodar o teste; esperado PASS.
- [ ] **Step 6:** Commit `feat(api): scaffold NestJS com baseline de segurança`.

### Task 2: Firebase Admin e guard de autenticação

**Files:**
- Create: `app/api/src/firebase/firebase.module.ts`, `firebase.service.ts`, `app/api/src/auth/firebase-auth.guard.ts`, `current-user.decorator.ts`
- Modify: `app/api/src/app.module.ts` (guard global via `APP_GUARD`)
- Test: `app/api/src/auth/firebase-auth.guard.spec.ts`

**Interfaces:**
- Produces: `FirebaseService { auth(): Auth; db(): Firestore }`; decorator `@Public()` (marca rota sem auth: `/health` e `/billing/webhook`); `@CurrentUser()` → `{ uid: string; email?: string }`; guard rejeita com 401 sem header `Authorization: Bearer <token>` ou com token inválido/expirado/revogado (`verifyIdToken(token, true)`).

- [ ] **Step 1: Teste falhando** (`FirebaseService` mockado): sem header → 401; token inválido → 401; token válido → request recebe `user.uid` do token; rota `@Public()` passa sem header; `uid` enviado no corpo é ignorado.
- [ ] **Step 2:** Rodar; esperado FAIL. **Step 3:** Implementar `FirebaseService` (inicializa admin com credenciais padrão do ambiente; usa emulator quando `FIRESTORE_EMULATOR_HOST` existe) e o guard. **Step 4:** Rodar; PASS.
- [ ] **Step 5:** Commit `feat(api): firebase admin e guard de ID token`.

### Task 3: Entitlement (plano grátis × Premium)

**Files:**
- Create: `app/api/src/entitlement/entitlement.module.ts`, `entitlement.service.ts`, `limits.ts`
- Test: `app/api/src/entitlement/entitlement.service.spec.ts`

**Interfaces:**
- Produces: `LIMITS = { free: { maxActiveAccounts: 2, historyMonths: 12, csv: false }, premium: { maxActiveAccounts: null, historyMonths: null, csv: true } }`; `EntitlementService.getPlan(uid): Promise<'free'|'premium'>` (premium se `subscriptions/{uid}.status ∈ {active, trialing}` **e** `currentPeriodEnd > now`); `EntitlementService.limitsFor(uid): Promise<Limits>`.

- [ ] **Step 1: Teste falhando:** sem documento → `free`; `active` com período futuro → `premium`; `active` com período vencido → `free`; `canceled` → `free`; `cancelAtPeriodEnd: true` ainda no período → `premium`.
- [ ] **Step 2–4:** FAIL → implementar (relógio injetável para teste) → PASS. **Step 5:** Commit `feat(api): entitlement`.

### Task 4: Perfil (`/me`), bootstrap e exclusão de conta

**Files:**
- Create: `app/api/src/me/me.module.ts`, `me.controller.ts`, `me.service.ts`, `default-categories.ts`
- Test: `app/api/test/me.e2e-spec.ts` (Firestore emulator)

**Interfaces:**
- Consumes: `FirebaseService`, `EntitlementService`.
- Produces: `GET /me` → `{ uid, displayName, currency: 'BRL', plan: 'free'|'premium', limits }`; cria `users/{uid}` e categorias padrão (despesa: Alimentação, Moradia, Transporte, Saúde, Lazer, Outros; receita: Salário, Outros) e uma conta "Carteira" no primeiro acesso, **de forma idempotente** (duas chamadas simultâneas não duplicam); `DELETE /me` → 204, apaga recursivamente `users/{uid}` (`recursiveDelete`), o doc `subscriptions/{uid}` e o usuário no Firebase Auth.

- [ ] **Step 1: Teste falhando:** primeira chamada cria 8 categorias e 1 conta; segunda chamada mantém 8 e 1; `Promise.all` de duas chamadas mantém 8 e 1; `DELETE /me` deixa `users/{uid}` vazio; usuário B não é afetado.
- [ ] **Step 2–4:** FAIL → implementar (IDs determinísticos para as padrão + `create()`/transação) → PASS. **Step 5:** Commit `feat(api): perfil, bootstrap e exclusão de conta`.

### Task 5: Contas

**Files:**
- Create: `app/api/src/accounts/{accounts.module,accounts.controller,accounts.service,dto}.ts`
- Test: `app/api/test/accounts.e2e-spec.ts`

**Interfaces:**
- Produces: `GET /accounts` (somente ativas por padrão; `?archived=true` inclui arquivadas), `POST /accounts {name: string 1–40, initialBalanceCents: int}`, `PATCH /accounts/:id`, `DELETE /accounts/:id` (**arquivar**, nunca apagar). Modelo: `{ id, name, initialBalanceCents, archived }`.

- [ ] **Step 1: Teste falhando:** plano grátis com 2 contas ativas → `POST` retorna 403 com `{code:'LIMIT_ACCOUNTS'}`; Premium cria a 3ª; arquivar libera vaga no grátis; usuário B lendo/editando conta de A → 404; nome vazio ou com 41 caracteres → 400; `initialBalanceCents: 1.5` → 400; **downgrade:** premium expirado com 3 contas mantém as 3 em `GET`, mas `POST` → 403.
- [ ] **Step 2–4:** FAIL → implementar → PASS. **Step 5:** Commit `feat(api): contas`.

### Task 6: Categorias

**Files:**
- Create: `app/api/src/categories/{categories.module,categories.controller,categories.service,dto}.ts`
- Test: `app/api/test/categories.e2e-spec.ts`

**Interfaces:**
- Produces: `GET /categories`, `POST /categories {name 1–30, type: 'income'|'expense', color: '#RRGGBB'}`, `PATCH /categories/:id` (não altera `type`), `DELETE /categories/:id` → 409 `{code:'CATEGORY_IN_USE'}` se houver lançamentos usando; senão 204.

- [ ] **Step 1: Teste falhando:** cria e lista; cor `red` → 400; `type` inválido → 400; DELETE com lançamento vinculado → 409; DELETE sem vínculo → 204; categoria de outro usuário → 404.
- [ ] **Step 2–4:** FAIL → implementar → PASS. **Step 5:** Commit `feat(api): categorias`.

### Task 7: Lançamentos (CRUD, histórico limitado e CSV)

**Files:**
- Create: `app/api/src/transactions/{transactions.module,transactions.controller,transactions.service,dto,csv}.ts`
- Test: `app/api/test/transactions.e2e-spec.ts`, `app/api/src/transactions/csv.spec.ts`

**Interfaces:**
- Consumes: `EntitlementService.limitsFor`, repositórios de contas/categorias (checagem de dono).
- Produces: `POST /transactions {type, amountCents: int 1..999_999_999, date: 'YYYY-MM-DD' (data real), accountId, categoryId, note?: ≤140}` (a categoria deve ter o mesmo `type`); `GET /transactions?month=YYYY-MM&categoryId?&accountId?` (ordenado por data desc; mês anterior a 12 meses no plano grátis → 403 `{code:'LIMIT_HISTORY'}`); `PATCH /transactions/:id`; `DELETE /transactions/:id` → 204; `GET /transactions/export.csv?month=` (Premium; grátis → 403 `{code:'PREMIUM_REQUIRED'}`). `toCsvCell(value: string): string` em `csv.ts` (escapa aspas/vírgula/quebra e prefixa `'` quando começa com `=`, `+`, `-`, `@` ou tab).

- [ ] **Step 1: Testes falhando:** `amountCents` `0`, `-5`, `10.5`, `"abc"`, `1_000_000_000` → 400; data `2026-02-30` e `2026-13-01` → 400; `accountId` de outro usuário → 404; categoria `income` com `type: 'expense'` → 400; usuário B em `GET/PATCH/DELETE` de lançamento de A → 404; grátis pedindo mês de 13 meses atrás → 403 e Premium → 200; CSV: `toCsvCell('=HYPERLINK("x")')` começa com `'`, `toCsvCell('a,"b"')` → `"a,""b"""`; grátis em `export.csv` → 403.
- [ ] **Step 2–4:** FAIL → implementar (limite de mês calculado sobre a string `YYYY-MM`, sem depender de fuso horário) → PASS. **Step 5:** Commit `feat(api): lançamentos`.

### Task 8: Resumo do mês

**Files:**
- Create: `app/api/src/summary/{summary.module,summary.controller,summary.service}.ts`
- Test: `app/api/test/summary.e2e-spec.ts`

**Interfaces:**
- Produces: `GET /summary?month=YYYY-MM` → `{ month, incomeCents, expenseCents, balanceCents, accountsBalanceCents, byCategory: [{categoryId, name, color, totalCents}] }` (`byCategory` só despesas, ordenado por total desc; `accountsBalanceCents` = saldos iniciais de contas ativas + todos os lançamentos até o fim do mês). Mesma regra de histórico do grátis da Task 7.

- [ ] **Step 1: Teste falhando:** dados conhecidos (2 receitas, 3 despesas, 2 categorias) produzem os totais exatos; lançamentos em `2026-01-31` e `2026-02-01` caem em meses diferentes; mês sem dados → zeros e `byCategory: []`; mês inválido (`2026-13`) → 400.
- [ ] **Step 2–4:** FAIL → implementar → PASS. **Step 5:** Commit `feat(api): resumo mensal`.

### Task 9: Billing Stripe (checkout, portal e webhook)

**Files:**
- Create: `app/api/src/billing/{billing.module,billing.controller,billing.service,stripe.provider,webhook.service}.ts`
- Test: `app/api/test/billing.e2e-spec.ts`, `app/api/src/billing/webhook.service.spec.ts`

**Interfaces:**
- Consumes: `Env` (Task 1), `@Public()` (Task 2).
- Produces: `POST /billing/checkout {interval: 'month'|'year'}` → `{ url }` (Checkout Session em modo `subscription`, `client_reference_id = uid`, `subscription_data.metadata.uid = uid`, `success_url`/`cancel_url` em `appUrl/ajustes/plano`, preço de `stripePriceMonthly|Yearly`); `POST /billing/portal` → `{ url }` (Customer Portal; 409 se o usuário não tem `stripeCustomerId`); `POST /billing/webhook` (`@Public()`, usa `req.rawBody`, `stripe.webhooks.constructEvent`). `WebhookService.handle(event: Stripe.Event): Promise<'processed'|'duplicate'|'ignored'>`. Grava `subscriptions/{uid}`: `{ status, currentPeriodEnd, cancelAtPeriodEnd, stripeCustomerId, stripeSubscriptionId, lastEventCreated }`. Eventos tratados: `checkout.session.completed`, `customer.subscription.created|updated|deleted`.

- [ ] **Step 1: Testes falhando:** assinatura inválida → 400 e nada gravado; mesmo `event.id` duas vezes → segundo retorna `'duplicate'` e não regrava (idempotência com `create()` em `stripe_events/{id}`); `subscription.updated` com `created` anterior a `lastEventCreated` → `'ignored'` (não regride); `subscription.deleted` → `status: 'canceled'`; evento sem `uid` identificável → `'ignored'` sem erro 500; sem `Authorization`, `POST /billing/checkout` → 401; o **corpo** do checkout nunca aceita `uid`/`plan`.
- [ ] **Step 2–4:** FAIL → implementar → PASS (Stripe mockado nos unitários; teste de assinatura usa `stripe.webhooks.generateTestHeaderString`). **Step 5:** Commit `feat(api): billing stripe`.

### Task 10: Regras do Firestore e `firebase.json`

**Files:**
- Modify: `firestore.rules` (raiz, versão nova em `app/firestore.rules`; a antiga permanece até a Task 15), `app/firebase.json`
- Test: `app/rules-test/rules.spec.ts` (`@firebase/rules-unit-testing`)

**Interfaces:**
- Produces: `app/firestore.rules` com apenas `match /{document=**} { allow read, write: if false; }`; `app/firebase.json` com `hosting.public = web/dist/web/browser`, rewrite `/api/**` → `run: { serviceId: 'financepro-api', region: 'southamerica-east1' }` e `**` → `/index.html`, headers de segurança (`Content-Security-Policy`, `X-Frame-Options: DENY`, `Referrer-Policy`, `X-Content-Type-Options`) e sem bloco `functions`.

- [ ] **Step 1: Teste falhando:** usuário autenticado **e** anônimo não lê nem escreve em `users/x`, `subscriptions/x`, `stripe_events/x` nem `login_sessions/x` (todos negados).
- [ ] **Step 2–4:** rodar com `firebase emulators:exec --only firestore "npm test"`; FAIL antes de criar o arquivo → PASS depois. **Step 5:** Commit `feat(security): firestore deny-all e hosting rewrite`.

### Task 11: Scaffold do Angular, design tokens e autenticação

**Files:**
- Create: `app/web/` (Angular CLI, standalone, SCSS), `src/styles/tokens.scss`, `src/app/core/auth.service.ts`, `auth.interceptor.ts`, `auth.guard.ts`, `api.service.ts`, `src/app/app.routes.ts`, `src/environments/*`
- Test: `src/app/core/auth.interceptor.spec.ts`, `auth.guard.spec.ts`

**Interfaces:**
- Produces: `AuthService { user: Signal<User|null>; ready: Signal<boolean>; signInWithGoogle(): Promise<void>; signInWithEmail(e, p): Promise<void>; signUpWithEmail(e, p): Promise<void>; signOut(): Promise<void>; getIdToken(): Promise<string|null> }`; `authInterceptor` anexa `Authorization: Bearer` apenas em chamadas `/api/**`; `authGuard` redireciona para `/entrar`; `ApiService` com métodos tipados por endpoint das Tasks 4–9 (`me()`, `listTransactions(month, filters)`, `createTransaction(dto)`, …). Tokens CSS: 1 cor de destaque, neutros, escala de espaçamento 4/8/12/16/24/32, raios, tipografia legível; cores de receita/despesa com contraste AA.

- [ ] **Step 1: Testes falhando:** interceptor adiciona o header em `/api/me` e **não** em `https://outro.site/x`; guard bloqueia sem usuário e libera com usuário.
- [ ] **Step 2–4:** FAIL → implementar (Firebase JS SDK apenas para Auth; **sem** Firestore no bundle) → PASS. **Step 5:** Verificar que `grep -r "firestore" app/web/src` não retorna imports do Firestore. **Step 6:** Commit `feat(web): scaffold, tokens e autenticação`.

### Task 12: Tela Entrar

**Files:**
- Create: `app/web/src/app/pages/login/login.component.{ts,html,scss}`
- Test: `login.component.spec.ts`

- [ ] **Step 1: Teste falhando:** renderiza botão "Continuar com Google" e formulário e-mail/senha; botão desabilitado com e-mail inválido; erro de credencial aparece em texto (`role="alert"`) sem revelar se o e-mail existe ("E-mail ou senha incorretos"); após login navega para `/`.
- [ ] **Step 2–4:** FAIL → implementar (uma coluna, um destaque, labels visíveis, foco visível) → PASS. **Step 5:** Commit `feat(web): tela de login`.

### Task 13: Início e lançamento rápido

**Files:**
- Create: `app/web/src/app/pages/home/home.component.*`, `app/web/src/app/features/quick-add/quick-add.sheet.*`, `app/web/src/app/shared/money.pipe.ts`, `app/web/src/app/shell/shell.component.*` (navegação inferior com 3 itens + botão "+")
- Test: `home.component.spec.ts`, `quick-add.sheet.spec.ts`, `money.pipe.spec.ts`

**Interfaces:**
- Produces: `MoneyPipe` (`123456` → `R$ 1.234,56`); `parseMoneyInput(text: string): number | null` (centavos; aceita `12,5` → 1250; rejeita vazio/negativo/letras).

- [ ] **Step 1: Testes falhando:** Início mostra saldo, receitas, despesas e gasto por categoria vindos de `/summary`; estado vazio com mensagem e chamada para lançar o primeiro gasto; "+" abre a folha com teclado numérico, **despesa** pré-selecionada, data de hoje e última categoria usada; salvar com valor vazio mostra erro e não chama a API; salvar com sucesso fecha a folha e atualiza o resumo; um gasto exige no máximo 3 toques (valor → categoria → salvar).
- [ ] **Step 2–4:** FAIL → implementar → PASS. **Step 5:** Commit `feat(web): início e lançamento rápido`.

### Task 14: Lançamentos e Ajustes

**Files:**
- Create: `app/web/src/app/pages/transactions/*`, `app/web/src/app/pages/settings/{settings,accounts,categories,plan}.component.*`
- Test: specs de cada componente

- [ ] **Step 1: Testes falhando:** lista agrupada por dia, seletor de mês, filtros por categoria/conta, editar e excluir com confirmação; mês fora do limite do grátis mostra mensagem curta e dispensável (sem bloquear a tela); Ajustes: gerenciar contas (arquivar) e categorias (erro 409 mostrado em linguagem clara), "Plano" com status, botões Assinar mensal/anual (chamam `/billing/checkout` e redirecionam para a `url`) e "Gerenciar assinatura" (portal), "Sair" e "Excluir minha conta" com confirmação digitando `EXCLUIR`; CSV só aparece como ação habilitada no Premium.
- [ ] **Step 2–4:** FAIL → implementar → PASS. **Step 5:** Commit `feat(web): lançamentos e ajustes`.

### Task 15: Deploy, CI, rotação de segredos e virada

**Files:**
- Create: `app/api/Dockerfile`, `.github/workflows/v2.yml`, `app/README.md`
- Modify: raiz `firebase.json` / `.firebaserc` (apontar para `app/` na virada)

- [ ] **Step 1:** `Dockerfile` multi-stage (Node 20 slim, usuário não-root, `npm ci --omit=dev`).
- [ ] **Step 2:** Workflow: testes da API (com emulador), testes do web, `npm audit --omit=dev --audit-level=high`, build; deploy só em `main` via Workload Identity (sem chave JSON no repo).
- [ ] **Step 3 (ação sua + minha):** Rotacionar as chaves e o segredo de webhook do Stripe; criar os segredos no Secret Manager; criar os dois Prices (mensal/anual) do plano Premium no Stripe; apontar o webhook para `https://<domínio>/api/billing/webhook`.
- [ ] **Step 4:** Deploy do Cloud Run em `southamerica-east1`, depois `firebase deploy --only hosting,firestore:rules` com as regras novas.
- [ ] **Step 5: Verificação de ponta a ponta:** cadastrar usuário novo; lançar gasto em ≤ 3 toques; consultar `GET /api/transactions` sem token → 401; tentar ler o Firestore direto com o SDK → permissão negada; fazer checkout de teste (cartão de teste) e confirmar que **só** o webhook libera Premium; cancelar pelo Portal e confirmar o retorno ao grátis no fim do período.
- [ ] **Step 6:** Remover do repositório o código antigo (`src/`, `android-app`, `win-app`, `apps`, `api/`, `functions/`, `Dockerfile` e `Caddyfile` antigos, `login_sessions`); commit `chore: remove app legado após virada`.
