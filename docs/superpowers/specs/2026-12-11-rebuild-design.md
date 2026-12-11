# FinancePro v2 — Design da reconstrução

Data: 2026-12-11 · Status: aguardando aprovação

## 1. Intenção e porquê
O FinancePro atual (~11 mil linhas de JS puro, sem camadas, vários alvos de plataforma, muitos recursos secundários) ficou complexo e inseguro. A v2 é um app de **gestão financeira simples**: o usuário entra e lança os gastos em segundos. Continua no Firebase.

## 2. Objetivos
- Abrir o app e registrar um gasto em até 3 toques.
- Ver o mês de relance: saldo, receitas, despesas e gasto por categoria.
- Segurança por padrão: o navegador nunca acessa o banco diretamente.
- Código pequeno, em camadas e testável.
- Assinatura Stripe discreta, que nunca atrapalha o uso básico.
- Design clean, validável em UX (hierarquia clara, poucos elementos, acessível).

## 3. Não-objetivos (saem da v2)
IA/Gemini, OCR, gamificação (selos, desafio 52 semanas), importação OFX, PDF, câmbio, tags/projetos, criptografia caseira (`crypto.js`), apps Android (Capacitor) e Windows (Tauri), Docker/Caddy, `apps/web`, metas.
Anti-goals: virar app com muitas telas e configurações; qualquer popup de venda que bloqueie o lançamento de gastos.

## 4. Abordagens consideradas (escolhida: A)
- **A. NestJS no Cloud Run + Angular no Firebase Hosting** — Hosting reescreve `/api/**` para o Cloud Run. Firestore com regras `deny all`; só a API (Admin SDK) lê e escreve. **Escolhida.**
- B. NestJS em Cloud Function — cold start e gambiarra de configuração; mesma segurança. Descartada.
- C. Angular direto no Firestore, API só para Stripe — segurança depende só de regras; API sem função. Descartada.

## 5. Arquitetura
```
Angular (Firebase Hosting)  ──/api/**──►  NestJS (Cloud Run)  ──Admin SDK──►  Firestore
        │                                      │
   Firebase Auth (login)               valida ID token em cada request
                                       Stripe (checkout, portal, webhook)
```
Monorepo em `app/`: `app/api` (NestJS) e `app/web` (Angular, standalone components, signals). Código antigo fica intocado até a virada.

## 6. Segurança (requisitos)
1. `firestore.rules`: `allow read, write: if false` em tudo. Sem `login_sessions`, sem tokens guardados no banco.
2. Guard global na API verifica o ID token do Firebase (`verifyIdToken`); `uid` vem sempre do token, nunca do corpo da requisição.
3. DTOs validados (`class-validator`, `whitelist` + `forbidNonWhitelisted`); valores monetários em **centavos inteiros**.
4. Helmet, CORS restrito ao domínio do app, rate limit (`@nestjs/throttler`), limite de tamanho de body.
5. Segredos (Stripe, etc.) no Secret Manager do Cloud Run; nada de segredo no front nem no git. Rotacionar as chaves Stripe hoje em uso por precaução.
6. Sem e-mails fixos de admin/presente no código. Acesso gratuito concedido (se necessário) é um campo no documento de assinatura, escrito só pelo servidor.
7. Direito do assinante vem **apenas do webhook** do Stripe (assinatura verificada, idempotente por `event.id`). Nunca por parâmetro de URL nem pelo cliente.
8. Limites do plano checados no servidor.

## 7. Modelo de dados (Firestore, só via API)
- `users/{uid}`: `displayName`, `createdAt`, `currency` (padrão BRL).
- `users/{uid}/accounts/{id}`: `name`, `initialBalanceCents`, `archived`.
- `users/{uid}/categories/{id}`: `name`, `type` (income|expense), `color`; categorias padrão criadas no primeiro acesso.
- `users/{uid}/transactions/{id}`: `type`, `amountCents`, `date` (YYYY-MM-DD), `accountId`, `categoryId`, `note`, `createdAt`.
- `subscriptions/{uid}`: `status`, `currentPeriodEnd`, `cancelAtPeriodEnd`, `stripeCustomerId`, `stripeSubscriptionId`.
- `stripe_events/{eventId}`: idempotência.

## 8. API (resumo)
`GET/POST/PATCH/DELETE /transactions` (filtro por mês/categoria/conta) · `GET /summary?month=` · CRUD de `/accounts` e `/categories` · `GET /me` (perfil + direito) · `POST /billing/checkout` · `POST /billing/portal` · `POST /billing/webhook` (público, só assinatura Stripe) · `DELETE /me` (exclui conta e dados).

## 9. Telas (Angular)
1. **Entrar** — botão Google + e-mail/senha.
2. **Início** — saldo do mês, receitas × despesas, gasto por categoria, últimas transações; botão flutuante "+" sempre visível.
3. **Novo lançamento** — folha rápida: valor (teclado numérico), receita/despesa, categoria, data (hoje por padrão), nota opcional.
4. **Lançamentos** — lista por mês, filtro por categoria/conta, editar/excluir.
5. **Ajustes** — contas, categorias, plano, sair, excluir conta.
Navegação inferior com 3 itens (Início, Lançamentos, Ajustes). Mobile-first; layout adaptado em desktop.

Design: fundo claro neutro, uma cor de destaque, tipografia legível, espaçamento generoso, receita/despesa diferenciadas por cor **e** sinal/ícone, contraste AA, alvos de toque ≥ 44px, modo escuro opcional (fase 2).

## 10. Assinatura (discreta) — minhas decisões
- **Plano gratuito completo para o essencial**: lançamentos ilimitados, categorias, dashboard do mês.
- **Premium** (um único plano, mensal ou anual): extras leves, como contas ilimitadas (grátis: até 2 contas), histórico acima de 12 meses e exportação CSV. Preços a definir por você (hoje: Plus R$14,90 e Pro R$29,90).
- Sem popup, sem banner, sem bloqueio no fluxo de lançar. O Premium aparece só em Ajustes → Plano e, quando o limite é atingido, como mensagem curta e dispensável no ponto exato.
- Checkout criado pelo servidor (Stripe Checkout) e gerenciamento/cancelamento pelo Customer Portal. Cancelar é fácil.

## 11. Testes e qualidade
Jest na API (serviços, guard, validação, webhook com assinatura inválida/duplicada); testes de componentes-chave no Angular; teste das regras `deny all` no emulador Firebase; checagem no emulador antes de cada deploy.

## 12. Deploy
Cloud Run (API, região `southamerica-east1`) + Firebase Hosting (web) no projeto `financeos-d033a`; exige plano Blaze. CI no GitHub Actions: testes → build → deploy.

## 13. Decisões deixadas ao construtor
Biblioteca de gráficos (leve, ex.: ng2-charts ou SVG simples), UI kit (preferência: CSS próprio com tokens, sem biblioteca pesada), organização interna dos módulos, paleta exata.

## 14. Decisões confirmadas
- **Migração:** a v2 começa limpa, sem migrar dados antigos.
- **Domínio:** mantém o domínio atual do Hosting.
- **Status:** design aprovado em 2026-12-11.
