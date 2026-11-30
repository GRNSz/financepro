# Fase 2.2 — nova web & assinatura

## Entregue

- Nova aplicação React em `apps/web`; a interface legada não é usada por ela.
- Login com Google ou e-mail/senha pelo Firebase Auth, sem login de visitante e sem dados financeiros fictícios persistidos.
- Área de assinatura simples com plano atual, Checkout e Portal do Cliente da Stripe.
- O cliente envia somente o token Firebase e um identificador de comando à API. Não contém chave Stripe, preço Stripe, plano autoritativo ou acesso ao Firestore.
- Antes de redirecionar, a web aceita somente URLs HTTPS de domínios `stripe.com` recebidas pela API.

## Decisões de UX

- Base neutra clara + verde profundo de alto contraste; corpo de texto legível e botões de 50px.
- Uma ação principal por contexto, linguagem direta e navegação curta.
- Teclado: link para pular ao conteúdo, foco visível, campos com rótulos reais e mensagens anunciadas.
- Movimentos mínimos e desativáveis por `prefers-reduced-motion`.

## Ambiente necessário

Copiar `.env.example` para um arquivo local não versionado e preencher os `VITE_FIREBASE_*` e `VITE_API_BASE_URL`. O site mostra um aviso seguro enquanto essas variáveis não existirem.
