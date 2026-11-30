import { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { billingApi } from './lib/api.js';
import { isFirebaseConfigured, loginWithEmail, loginWithGoogle, logout, observeUser, registerWithEmail, resetPassword } from './lib/firebase.js';
import { Dashboard } from './dashboard.jsx';
import './styles.css';

const plans = [
  { id: 'free', name: 'Grátis', monthlyCents: 0, note: 'Para começar sem pressa.', points: ['1 conta e 1 cartão', 'Lançamentos manuais', 'Visão essencial'] },
  { id: 'plus', name: 'Plus', monthlyCents: 1490, note: 'Mais espaço para organizar.', points: ['Até 5 contas e cartões', 'Orçamentos e metas', 'Importação e calendário'], featured: true },
  { id: 'pro', name: 'Pro', monthlyCents: 2990, note: 'Para uma visão mais completa.', points: ['Limites ampliados', 'Relatórios avançados', 'Atendimento prioritário'] }
];

const money = new Intl.NumberFormat(navigator.language || 'pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 2 });

function errorText(error) {
  if (error?.code === 'auth/invalid-credential') return 'E-mail ou senha não conferem.';
  if (error?.code === 'auth/email-already-in-use') return 'Este e-mail já possui cadastro.';
  if (error?.code === 'auth/weak-password') return 'Use uma senha com pelo menos 6 caracteres.';
  if (error?.code === 'auth/popup-closed-by-user') return 'A janela de login foi fechada antes de terminar.';
  return error?.message || 'Não foi possível concluir agora. Tente novamente.';
}

function Brand() {
  return <a className="brand" href="/" aria-label="PoupaFy, início" translate="no"><span aria-hidden="true">P</span>oupaFy</a>;
}

function AuthCard({ onSignedIn }) {
  const [mode, setMode] = useState('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const isRegister = mode === 'register';

  async function run(action) {
    setBusy(true); setNotice('');
    try { await action(); onSignedIn?.(); }
    catch (error) { setNotice(errorText(error)); }
    finally { setBusy(false); }
  }
  return <section className="auth-card" aria-labelledby="auth-title">
    <p className="eyebrow">Seu espaço, do seu jeito</p>
    <h1 id="auth-title">Organize seu dinheiro com calma.</h1>
    <p className="lede">Tudo começa por uma conta segura. Você escolhe o próximo passo.</p>
    {!isFirebaseConfigured() && <p className="notice warning" role="status">Ambiente de demonstração: conecte o Firebase para entrar.</p>}
    <button className="button google" type="button" disabled={busy || !isFirebaseConfigured()} onClick={() => run(loginWithGoogle)}>
      <span aria-hidden="true">G</span> Continuar com Google
    </button>
    <div className="divider"><span>ou use seu e-mail</span></div>
    <form onSubmit={(event) => { event.preventDefault(); run(() => isRegister ? registerWithEmail(email, password) : loginWithEmail(email, password)); }}>
      <label htmlFor="email">E-mail</label>
      <input id="email" name="email" type="email" autoComplete="email" spellCheck="false" value={email} onChange={(event) => setEmail(event.target.value)} required disabled={busy} />
      <label htmlFor="password">Senha</label>
      <input id="password" name="password" type="password" autoComplete={isRegister ? 'new-password' : 'current-password'} minLength="6" value={password} onChange={(event) => setPassword(event.target.value)} required disabled={busy} />
      {notice && <p className="notice" role="alert">{notice}</p>}
      <button className="button primary" disabled={busy || !isFirebaseConfigured()}>{busy ? 'Aguarde…' : isRegister ? 'Criar conta' : 'Entrar com e-mail'}</button>
    </form>
    <div className="auth-links">
      <button type="button" className="text-button" onClick={() => { setMode(isRegister ? 'login' : 'register'); setNotice(''); }}>{isRegister ? 'Já tenho uma conta' : 'Criar uma conta'}</button>
      {!isRegister && <button type="button" className="text-button" disabled={!email || busy || !isFirebaseConfigured()} onClick={() => run(async () => { await resetPassword(email); setNotice('Enviamos um link para redefinir sua senha.'); })}>Esqueci a senha</button>}
    </div>
    <p className="security-line">🔒 Seus dados são protegidos. O PoupaFy não armazena sua senha.</p>
  </section>;
}

function PlanCard({ plan, currentPlan, onChoose, busy }) {
  const current = plan.id === currentPlan;
  return <article className={`plan ${plan.featured ? 'featured' : ''}`} aria-label={`Plano ${plan.name}`}>
    {plan.featured && <span className="recommended">Mais escolhido</span>}
    <h2>{plan.name}</h2><p className="plan-note">{plan.note}</p>
    <p className="price">{money.format(plan.monthlyCents / 100)}<small>{plan.id !== 'free' && ' / mês'}</small></p>
    <ul>{plan.points.map((point) => <li key={point}>{point}</li>)}</ul>
    <button className={`button ${plan.featured ? 'primary' : 'secondary'}`} type="button" disabled={busy || current || plan.id === 'free'} onClick={() => onChoose(plan.id)}>
      {current ? 'Seu plano atual' : plan.id === 'free' ? 'Plano inicial' : `Escolher ${plan.name}`}
    </button>
  </article>;
}

function Billing({ user }) {
  const [subscription, setSubscription] = useState(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const params = useMemo(() => new URLSearchParams(window.location.search), []);

  async function load() {
    try { setSubscription(await billingApi.subscription()); }
    catch (error) { setNotice(errorText(error)); }
  }
  useEffect(() => { load(); }, []);
  useEffect(() => { if (params.get('checkout') === 'success') { setNotice('Recebemos sua solicitação. A confirmação do pagamento pode levar alguns instantes.'); load(); } }, [params]);

  async function choose(plan) {
    setBusy(true); setNotice('');
    try { window.location.assign(await billingApi.checkout(plan, 'monthly')); }
    catch (error) { setNotice(errorText(error)); setBusy(false); }
  }
  async function manage() {
    setBusy(true); setNotice('');
    try { window.location.assign(await billingApi.portal()); }
    catch (error) { setNotice(errorText(error)); setBusy(false); }
  }
  return <><a className="skip-link" href="#main-content">Pular para o conteúdo</a><main className="app-shell" id="main-content">
    <header className="app-header"><Brand /><div><span className="account-name">{user.displayName || user.email}</span><button className="text-button" onClick={logout}>Sair</button></div></header>
    <section className="welcome"><p className="eyebrow">Assinatura</p><h1>Escolha somente o que faz sentido para você.</h1><p>Sem letras miúdas. Você pode mudar ou cancelar quando quiser.</p></section>
    {notice && <p className="notice page-notice" role="status">{notice}</p>}
    <section className="current-plan" aria-live="polite"><div><span>Seu plano atual</span><strong>{subscription?.plan ? subscription.plan[0].toUpperCase() + subscription.plan.slice(1) : 'Carregando…'}</strong></div>{subscription?.plan !== 'free' && <button className="button secondary" type="button" disabled={busy} onClick={manage}>{busy ? 'Aguarde…' : 'Gerenciar assinatura'}</button>}</section>
    <section className="plans" aria-label="Planos PoupaFy">{plans.map((plan) => <PlanCard key={plan.id} plan={plan} currentPlan={subscription?.plan} onChoose={choose} busy={busy} />)}</section>
    <aside className="help-note"><strong>Precisa de ajuda?</strong><span>Leia cada tela com calma. O pagamento acontece no ambiente seguro da Stripe.</span></aside>
  </main></>;
}

function App() {
  const [user, setUser] = useState(undefined);
  useEffect(() => observeUser(setUser), []);
  if (user === undefined) return <main className="loading" aria-live="polite">Preparando seu espaço…</main>;
  const page = new URLSearchParams(window.location.search).get('page');
  return user ? (page === 'subscription' ? <Billing user={user} /> : <Dashboard user={user} />) : <><a className="skip-link" href="#main-content">Pular para o conteúdo</a><main className="auth-page" id="main-content"><header><Brand /><span>Controle financeiro, sem complicação.</span></header><AuthCard /></main></>;
}

createRoot(document.getElementById('root')).render(<App />);
