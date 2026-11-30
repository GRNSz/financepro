import { useCallback, useEffect, useMemo, useState } from 'react';
import { accountBalances } from './lib/account-balances.js';
import { financeApi } from './lib/api.js';
import { budgetSnapshots } from './lib/budget-metrics.js';
import { cashFlowForecast } from './lib/cash-flow-forecast.js';
import { cardInvoiceSnapshots } from './lib/card-invoices.js';
import { dueAlerts } from './lib/due-alerts.js';
import { financialInsights } from './lib/financial-insights.js';
import { logout } from './lib/firebase.js';
import { copyInsightPreferences, DEFAULT_INSIGHT_PREFERENCES, INSIGHT_KINDS, visibleInsights } from './lib/insight-preferences.js';
import { incomeExpenseEvolution, monthlyReport } from './lib/report-metrics.js';
import { monthlyPlanning } from './lib/monthly-planning.js';
import { reconciliationHistory, reconciliationStatus } from './lib/reconciliation.js';
import { parseStatementFile, statementImportPreview } from './lib/statement-import.js';
import { updateScenarioAdjustment } from './lib/scenario-adjustments.js';
import { scenarioForecastComparison } from './lib/scenario-comparison.js';
import { scenarioConversionPayload } from './lib/scenario-conversion.js';
import { filterTransactions } from './lib/transaction-filters.js';
import { weeklyReview } from './lib/weekly-review.js';

const formatter = new Intl.NumberFormat(navigator.language || 'pt-BR', { style: 'currency', currency: 'BRL' });
const dateFormatter = new Intl.DateTimeFormat(navigator.language || 'pt-BR', { day: '2-digit', month: 'short', year: 'numeric' });
const today = () => new Date().toISOString().slice(0, 10);
const idFor = (prefix) => `${prefix}_${crypto.randomUUID().replaceAll('-', '')}`;
const money = (cents = 0) => formatter.format(cents / 100);
const moneyInput = (cents = 0) => (cents / 100).toFixed(2).replace('.', ',');
const pageTitle = {
  overview: 'Início',
  transactions: 'Lançamentos',
  accounts: 'Contas',
  cards: 'Cartões',
  categories: 'Categorias',
  budgets: 'Orçamentos',
  goals: 'Metas',
  debts: 'Dívidas',
  savings: 'Reservas',
  recurring: 'Recorrentes',
  reports: 'Relatórios',
  subscription: 'Assinatura'
};
const pageDescription = {
  transactions: 'Registre, revise e ajuste cada movimentação com calma.',
  accounts: 'Veja onde seu dinheiro está e mantenha os saldos iniciais em ordem.',
  cards: 'Acompanhe seus cartões sem complicação.',
  budgets: 'Defina limites mensais para cada parte da sua vida.',
  goals: 'Transforme planos em valores que você consegue acompanhar.',
  debts: 'Mantenha prazos, juros e saldos em um único lugar.',
  savings: 'Separe suas reservas e veja o que já construiu.',
  recurring: 'Programe o que se repete todo mês.',
  reports: 'Entenda para onde foi seu dinheiro e acompanhe seu ritmo mensal.',
  categories: 'Separe entradas e saídas com nomes simples.',
  subscription: 'Gerencie seu acesso e acompanhe o plano ativo.'
};
const deleteTitle = {
  transactions: 'este lançamento',
  accounts: 'esta conta',
  cards: 'este cartão',
  categories: 'esta categoria',
  budgets: 'este orçamento',
  goals: 'esta meta',
  debts: 'esta dívida',
  savings: 'esta reserva',
  recurring: 'este recorrente'
};
const emptyTransactionFilters = Object.freeze({ search: '', month: '', categoryId: '', accountId: '', cardId: '' });

function parseCents(value) {
  const normalized = String(value).trim().replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return null;
  const cents = Math.round(Number(normalized) * 100);
  return Number.isSafeInteger(cents) && cents > 0 ? cents : null;
}

function parseNonNegativeCents(value) {
  const normalized = String(value).trim().replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return null;
  const cents = Math.round(Number(normalized) * 100);
  return Number.isSafeInteger(cents) && cents >= 0 ? cents : null;
}

function parseSignedCents(value) {
  const normalized = String(value).trim().replace(',', '.');
  if (!/^-?\d+(\.\d{1,2})?$/.test(normalized)) return null;
  const cents = Math.round(Number(normalized) * 100);
  return Number.isSafeInteger(cents) ? cents : null;
}

function parseRateBps(value) {
  const normalized = String(value).trim().replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return null;
  const bps = Math.round(Number(normalized) * 100);
  return Number.isSafeInteger(bps) && bps >= 0 && bps <= 100000 ? bps : null;
}

function budgetMessage({ availableCents, overageCents, spentCents, limitCents, tone }) {
  if (overageCents) return `Acima do limite em ${money(overageCents)}.`;
  if (tone === 'danger') return 'Limite atingido.';
  if (limitCents === 0 && spentCents === 0) return 'Nenhum gasto registrado.';
  return `Restam ${money(availableCents)}.`;
}

function cardInvoiceMessage({ availableCents, overageCents, tone }) {
  if (overageCents) return `Limite excedido em ${money(overageCents)}.`;
  if (tone === 'danger') return 'Limite do ciclo atingido.';
  return `Disponível no ciclo: ${money(availableCents)}.`;
}

function readTransactionFilters() {
  const params = new URLSearchParams(window.location.search);
  return {
    search: params.get('search') || '',
    month: params.get('month') || '',
    categoryId: params.get('category') || '',
    accountId: params.get('account') || '',
    cardId: params.get('card') || ''
  };
}

function writeTransactionFilters(filters) {
  const url = new URL(window.location.href);
  const values = { search: filters.search, month: filters.month, category: filters.categoryId, account: filters.accountId, card: filters.cardId };
  Object.entries(values).forEach(([key, value]) => value ? url.searchParams.set(key, value) : url.searchParams.delete(key));
  window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
}

function useTransactionFilters() {
  const [filters, setFilters] = useState(readTransactionFilters);

  useEffect(() => { writeTransactionFilters(filters); }, [filters]);
  useEffect(() => {
    const sync = () => setFilters(readTransactionFilters());
    window.addEventListener('popstate', sync);
    return () => window.removeEventListener('popstate', sync);
  }, []);

  return {
    filters,
    updateFilter: (field, value) => setFilters((current) => ({ ...current, [field]: value })),
    clearFilters: () => setFilters({ ...emptyTransactionFilters })
  };
}

function Brand() {
  return <a className="brand" href="/" aria-label="PoupaFy, início" translate="no"><span aria-hidden="true">P</span>oupaFy</a>;
}

function useFinanceData() {
  const [data, setData] = useState({ accounts: [], cards: [], categories: [], budgets: [], goals: [], debts: [], savings: [], recurring: [], scenarios: [], insightEvents: [], insightPreferences: null, reconciliations: [], transactions: [] });
  const [status, setStatus] = useState({ loading: true, error: '' });

  const reload = useCallback(async () => {
    setStatus({ loading: true, error: '' });
    try {
      await financeApi.materializeRecurrences().catch(() => null);
      const [accounts, cards, categories, budgets, goals, debts, savings, recurring, scenarios, insightEvents, insightPreferenceItems, reconciliations, transactions] = await Promise.all(
        ['accounts', 'cards', 'categories', 'budgets', 'goals', 'debts', 'savings', 'recurring', 'scenarios', 'insight-events', 'insight-preferences', 'reconciliations', 'transactions'].map(financeApi.list)
      );
      setData({ accounts, cards, categories, budgets, goals, debts, savings, recurring, scenarios, insightEvents, insightPreferences: insightPreferenceItems[0] || null, reconciliations, transactions });
      setStatus({ loading: false, error: '' });
    } catch (error) {
      setStatus({ loading: false, error: error.message || 'Não foi possível carregar seus dados.' });
    }
  }, []);

  useEffect(() => { reload(); }, [reload]);
  const addScenario = useCallback((scenario) => {
    setData((current) => ({ ...current, scenarios: [scenario, ...current.scenarios] }));
  }, []);
  const addInsightEvent = useCallback((event) => {
    setData((current) => ({ ...current, insightEvents: [event, ...current.insightEvents] }));
  }, []);
  const addReconciliation = useCallback((reconciliation) => {
    setData((current) => ({ ...current, reconciliations: [reconciliation, ...current.reconciliations] }));
  }, []);
  const addTransactions = useCallback((transactions) => {
    setData((current) => ({ ...current, transactions: [...transactions, ...current.transactions] }));
  }, []);
  const resolveReconciliation = useCallback(({ reconciliation, transaction }) => {
    setData((current) => ({
      ...current,
      reconciliations: current.reconciliations.map((item) => item.id === reconciliation.id ? reconciliation : item),
      transactions: [transaction, ...current.transactions]
    }));
  }, []);
  const saveInsightPreferences = useCallback((preferences) => {
    setData((current) => ({ ...current, insightPreferences: preferences }));
  }, []);
  return { ...data, ...status, reload, addScenario, addInsightEvent, addReconciliation, addTransactions, resolveReconciliation, saveInsightPreferences };
}

function Nav({ page }) {
  const items = [['overview', 'Início'], ['transactions', 'Lançamentos'], ['reports', 'Relatórios'], ['accounts', 'Contas'], ['cards', 'Cartões'], ['categories', 'Categorias'], ['budgets', 'Orçamentos'], ['goals', 'Metas'], ['debts', 'Dívidas'], ['savings', 'Reservas'], ['recurring', 'Recorrentes'], ['subscription', 'Assinatura']];
  const primaryItems = items.slice(0, 6);
  const secondaryItems = items.slice(6);
  const hasSecondaryPage = secondaryItems.some(([id]) => id === page);
  const link = ([id, label]) => <a key={id} className={page === id ? 'active' : ''} href={id === 'overview' ? '/' : `?page=${id}`} aria-current={page === id ? 'page' : undefined}>{label}</a>;
  return <nav className="workspace-nav" aria-label="Navegação principal">{primaryItems.map(link)}<details className="nav-more" open={hasSecondaryPage}><summary className={hasSecondaryPage ? 'active' : ''}>Mais</summary><div className="nav-more-menu">{secondaryItems.map(link)}</div></details></nav>;
}

function Empty({ title, children, action }) {
  return <section className="empty-state"><h2>{title}</h2><p>{children}</p>{action}</section>;
}

function Feedback({ children, error = false }) {
  return children ? <p className={`workspace-feedback ${error ? 'error' : ''}`} role={error ? 'alert' : 'status'}>{children}</p> : null;
}

function FormHeader({ title, description, editing, onCancel }) {
  return (
    <div className="entry-form-header">
      <div>
        <h2>{title}</h2>
        <p>{description}</p>
      </div>
      {editing ? <button type="button" className="text-button" onClick={onCancel}>Cancelar edição</button> : null}
    </div>
  );
}

function FormActions({ busy, submitLabel, cancelLabel = 'Cancelar', onCancel }) {
  return (
    <div className="form-actions">
      {onCancel ? <button type="button" className="button secondary" onClick={onCancel}>{cancelLabel}</button> : null}
      <button className="button primary" disabled={busy}>{busy ? 'Salvando…' : submitLabel}</button>
    </div>
  );
}

function RecordActions({ label, onEdit, onDelete }) {
  return (
    <div className="record-actions">
      {onEdit ? <button type="button" className="mini-button" onClick={onEdit} aria-label={`Editar ${label}`}>Editar</button> : null}
      {onDelete ? <button type="button" className="mini-button danger" onClick={onDelete} aria-label={`Excluir ${label}`}>Excluir</button> : null}
    </div>
  );
}

function ConfirmDeleteCard({ item, busy, onCancel, onConfirm }) {
  if (!item) return null;
  return (
    <section className="danger-card" aria-live="polite">
      <p className="eyebrow">Confirmação</p>
      <h2>Excluir {deleteTitle[item.resource] || 'este item'}?</h2>
      <p>
        {item.name ? <><strong>{item.name}</strong> será removido permanentemente.</> : 'A remoção é permanente.'}
        {' '}Se existir vínculo com outros registros, a API vai bloquear a exclusão.
      </p>
      <div className="form-actions">
        <button type="button" className="button secondary" onClick={onCancel}>Manter item</button>
        <button type="button" className="button danger-button" onClick={onConfirm} disabled={busy}>{busy ? 'Excluindo…' : 'Confirmar exclusão'}</button>
      </div>
    </section>
  );
}

function formCardProps(editing, createTitle, editTitle, createDescription, editDescription, onCancel) {
  return {
    title: editing ? editTitle : createTitle,
    description: editing ? editDescription : createDescription,
    editing: Boolean(editing),
    onCancel
  };
}

function AccountForm({ initialData, onDone, onCancel }) {
  const editing = Boolean(initialData);
  const [name, setName] = useState(initialData?.name || '');
  const [kind, setKind] = useState(initialData?.kind || 'bank');
  const [balance, setBalance] = useState(initialData ? moneyInput(initialData.openingBalanceCents || 0) : '0');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event) {
    event.preventDefault();
    setError('');
    const parsed = parseSignedCents(balance);
    if (parsed == null) return setError('Informe o saldo usando números, por exemplo: 150,00.');
    setBusy(true);
    try {
      await financeApi.save('accounts', initialData?.id || idFor('account'), {
        name: name.trim(),
        kind,
        openingBalanceCents: parsed,
        ...(initialData?.color ? { color: initialData.color } : {})
      }, initialData?.revision);
      await onDone(editing ? 'Conta atualizada.' : 'Conta adicionada.');
    } catch (cause) {
      setError(cause.message || 'Não foi possível salvar a conta.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="entry-form" onSubmit={submit}>
      <FormHeader {...formCardProps(editing, 'Nova conta', 'Editar conta', 'Adicione a conta onde seu dinheiro fica.', 'Ajuste o nome, tipo ou saldo inicial desta conta.', onCancel)} />
      <label htmlFor="account-name">Nome da conta</label>
      <input id="account-name" name="account-name" maxLength="80" value={name} onChange={(event) => setName(event.target.value)} placeholder="Ex.: Conta principal" required />
      <label htmlFor="account-kind">Tipo</label>
      <select id="account-kind" name="account-kind" value={kind} onChange={(event) => setKind(event.target.value)}>
        <option value="bank">Conta bancária</option>
        <option value="cash">Dinheiro</option>
        <option value="investment">Investimento</option>
      </select>
      <label htmlFor="account-balance">Saldo inicial</label>
      <input id="account-balance" name="account-balance" inputMode="decimal" value={balance} onChange={(event) => setBalance(event.target.value)} placeholder="0,00" required />
      <Feedback error>{error}</Feedback>
      <FormActions busy={busy} submitLabel={editing ? 'Salvar alterações' : 'Salvar conta'} onCancel={editing ? onCancel : null} />
    </form>
  );
}

function CategoryForm({ initialData, onDone, onCancel }) {
  const editing = Boolean(initialData);
  const [name, setName] = useState(initialData?.name || '');
  const [type, setType] = useState(initialData?.type || 'expense');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await financeApi.save('categories', initialData?.id || idFor('category'), {
        name: name.trim(),
        type,
        ...(initialData?.color ? { color: initialData.color } : {}),
        ...(initialData?.icon ? { icon: initialData.icon } : {})
      }, initialData?.revision);
      await onDone(editing ? 'Categoria atualizada.' : 'Categoria adicionada.');
    } catch (cause) {
      setError(cause.message || 'Não foi possível salvar a categoria.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="entry-form" onSubmit={submit}>
      <FormHeader {...formCardProps(editing, 'Nova categoria', 'Editar categoria', 'Use nomes simples, como “Mercado” ou “Salário”.', 'Revise o nome e o tipo para manter seus lançamentos organizados.', onCancel)} />
      <label htmlFor="category-name">Nome</label>
      <input id="category-name" name="category-name" maxLength="60" value={name} onChange={(event) => setName(event.target.value)} placeholder="Ex.: Mercado" required />
      <fieldset>
        <legend>Tipo</legend>
        <label className="choice"><input type="radio" name="category-type" value="expense" checked={type === 'expense'} onChange={() => setType('expense')} /> Saída</label>
        <label className="choice"><input type="radio" name="category-type" value="income" checked={type === 'income'} onChange={() => setType('income')} /> Entrada</label>
      </fieldset>
      <Feedback error>{error}</Feedback>
      <FormActions busy={busy} submitLabel={editing ? 'Salvar alterações' : 'Salvar categoria'} onCancel={editing ? onCancel : null} />
    </form>
  );
}

function CardForm({ initialData, onDone, onCancel }) {
  const editing = Boolean(initialData);
  const [name, setName] = useState(initialData?.name || '');
  const [closingDay, setClosingDay] = useState(String(initialData?.closingDay || 10));
  const [dueDay, setDueDay] = useState(String(initialData?.dueDay || 17));
  const [limit, setLimit] = useState(initialData ? moneyInput(initialData.limitCents || 0) : '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event) {
    event.preventDefault();
    const limitCents = parseCents(limit);
    if (limitCents == null) return setError('Informe o limite do cartão, por exemplo: 1500,00.');
    setBusy(true);
    setError('');
    try {
      await financeApi.save('cards', initialData?.id || idFor('card'), {
        name: name.trim(),
        closingDay: Number(closingDay),
        dueDay: Number(dueDay),
        limitCents,
        ...(initialData?.color ? { color: initialData.color } : {})
      }, initialData?.revision);
      await onDone(editing ? 'Cartão atualizado.' : 'Cartão adicionado.');
    } catch (cause) {
      setError(cause.message || 'Não foi possível salvar o cartão.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="entry-form" onSubmit={submit}>
      <FormHeader {...formCardProps(editing, 'Novo cartão', 'Editar cartão', 'Você verá as compras deste cartão junto dos lançamentos.', 'Atualize limite, vencimento ou nome do cartão.', onCancel)} />
      <label htmlFor="card-name">Nome do cartão</label>
      <input id="card-name" name="card-name" maxLength="80" value={name} onChange={(event) => setName(event.target.value)} placeholder="Ex.: Cartão principal" required />
      <label htmlFor="card-limit">Limite</label>
      <input id="card-limit" name="card-limit" inputMode="decimal" value={limit} onChange={(event) => setLimit(event.target.value)} placeholder="0,00" required />
      <div className="form-row">
        <label htmlFor="card-closing">Fecha no dia
          <select id="card-closing" name="card-closing" value={closingDay} onChange={(event) => setClosingDay(event.target.value)}>
            {Array.from({ length: 31 }, (_, index) => <option key={index + 1} value={index + 1}>{index + 1}</option>)}
          </select>
        </label>
        <label htmlFor="card-due">Vence no dia
          <select id="card-due" name="card-due" value={dueDay} onChange={(event) => setDueDay(event.target.value)}>
            {Array.from({ length: 31 }, (_, index) => <option key={index + 1} value={index + 1}>{index + 1}</option>)}
          </select>
        </label>
      </div>
      <Feedback error>{error}</Feedback>
      <FormActions busy={busy} submitLabel={editing ? 'Salvar alterações' : 'Salvar cartão'} onCancel={editing ? onCancel : null} />
    </form>
  );
}

function RecurringForm({ accounts, categories, initialData, onDone, onCancel }) {
  const editing = Boolean(initialData);
  const [description, setDescription] = useState(initialData?.description || '');
  const [amount, setAmount] = useState(initialData ? moneyInput(initialData.amountCents || 0) : '');
  const [direction, setDirection] = useState(initialData?.direction || 'expense');
  const [accountId, setAccountId] = useState(initialData?.accountId || accounts[0]?.id || '');
  const [categoryId, setCategoryId] = useState(initialData?.categoryId || '');
  const [dayOfMonth, setDayOfMonth] = useState(String(initialData?.dayOfMonth || 1));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const matching = categories.filter((category) => category.type === direction);

  async function submit(event) {
    event.preventDefault();
    const amountCents = parseCents(amount);
    if (!amountCents) return setError('Informe um valor maior que zero.');
    setBusy(true);
    setError('');
    try {
      await financeApi.save('recurring', initialData?.id || idFor('recurring'), {
        description: description.trim(),
        amountCents,
        direction,
        accountId,
        ...(categoryId ? { categoryId } : {}),
        dayOfMonth: Number(dayOfMonth),
        ...(initialData?.startsOn ? { startsOn: initialData.startsOn } : {}),
        active: initialData?.active ?? true
      }, initialData?.revision);
      await onDone(editing ? 'Recorrente atualizado.' : 'Lançamento recorrente programado.');
    } catch (cause) {
      setError(cause.message || 'Não foi possível salvar.');
    } finally {
      setBusy(false);
    }
  }

  if (!accounts.length) {
    return <Empty title="Primeiro, adicione uma conta">A recorrência precisa saber em qual conta lançar.<a className="button primary" href="?page=accounts">Adicionar conta</a></Empty>;
  }

  return (
    <form className="entry-form" onSubmit={submit}>
      <FormHeader {...formCardProps(editing, 'Novo recorrente', 'Editar recorrente', 'O sistema criará este lançamento todo mês no dia escolhido.', 'Ajuste o valor, a data ou a conta deste lançamento recorrente.', onCancel)} />
      <fieldset>
        <legend>Tipo</legend>
        <label className="choice"><input type="radio" name="recurring-direction" checked={direction === 'expense'} onChange={() => { setDirection('expense'); setCategoryId(''); }} /> Saída</label>
        <label className="choice"><input type="radio" name="recurring-direction" checked={direction === 'income'} onChange={() => { setDirection('income'); setCategoryId(''); }} /> Entrada</label>
      </fieldset>
      <label htmlFor="recurring-description">O que é?</label>
      <input id="recurring-description" name="recurring-description" maxLength="140" value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Ex.: Aluguel" required />
      <label htmlFor="recurring-amount">Valor</label>
      <input id="recurring-amount" name="recurring-amount" inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="0,00" required />
      <label htmlFor="recurring-day">Dia do mês</label>
      <select id="recurring-day" name="recurring-day" value={dayOfMonth} onChange={(event) => setDayOfMonth(event.target.value)}>
        {Array.from({ length: 31 }, (_, index) => <option key={index + 1} value={index + 1}>{index + 1}</option>)}
      </select>
      <label htmlFor="recurring-account">Conta</label>
      <select id="recurring-account" name="recurring-account" value={accountId} onChange={(event) => setAccountId(event.target.value)}>
        {accounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}
      </select>
      <label htmlFor="recurring-category">Categoria <span className="optional">(opcional)</span></label>
      <select id="recurring-category" name="recurring-category" value={categoryId} onChange={(event) => setCategoryId(event.target.value)}>
        <option value="">Sem categoria</option>
        {matching.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
      </select>
      <Feedback error>{error}</Feedback>
      <FormActions busy={busy} submitLabel={editing ? 'Salvar alterações' : 'Programar lançamento'} onCancel={editing ? onCancel : null} />
    </form>
  );
}

function BudgetForm({ categories, initialData, onDone, onCancel }) {
  const editing = Boolean(initialData);
  const [name, setName] = useState(initialData?.name || '');
  const [month, setMonth] = useState(initialData?.month || today().slice(0, 7));
  const [limit, setLimit] = useState(initialData ? moneyInput(initialData.limitCents) : '');
  const [categoryId, setCategoryId] = useState(initialData?.categoryId || categories.find((item) => item.type === 'expense')?.id || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const expenseCategories = categories.filter((item) => item.type === 'expense');

  async function submit(event) {
    event.preventDefault();
    const limitCents = parseNonNegativeCents(limit);
    if (limitCents == null) return setError('Informe um limite válido, como 850,00.');
    setBusy(true);
    setError('');
    try {
      await financeApi.save('budgets', initialData?.id || idFor('budget'), { name: name.trim(), month, limitCents, categoryId }, initialData?.revision);
      await onDone(editing ? 'Orçamento atualizado.' : 'Orçamento criado.');
    } catch (cause) {
      setError(cause.message || 'Não foi possível salvar o orçamento.');
    } finally {
      setBusy(false);
    }
  }

  if (!expenseCategories.length) return <Empty title="Crie uma categoria de saída antes">O orçamento precisa de uma categoria para acompanhar um limite mensal.<a className="button primary" href="?page=categories">Criar categoria</a></Empty>;

  return <form className="entry-form" onSubmit={submit}>
    <FormHeader {...formCardProps(editing, 'Novo orçamento', 'Editar orçamento', 'Defina um limite mensal simples para uma categoria.', 'Ajuste o período, o limite ou a categoria acompanhada.', onCancel)} />
    <label htmlFor="budget-name">Nome</label>
    <input id="budget-name" name="budget-name" maxLength="80" value={name} onChange={(event) => setName(event.target.value)} placeholder="Ex.: Alimentação de agosto" required />
    <label htmlFor="budget-month">Mês</label>
    <input id="budget-month" name="budget-month" type="month" value={month} onChange={(event) => setMonth(event.target.value)} required />
    <label htmlFor="budget-category">Categoria</label>
    <select id="budget-category" name="budget-category" value={categoryId} onChange={(event) => setCategoryId(event.target.value)} required>
      {expenseCategories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
    </select>
    <label htmlFor="budget-limit">Limite do mês</label>
    <input id="budget-limit" name="budget-limit" inputMode="decimal" value={limit} onChange={(event) => setLimit(event.target.value)} placeholder="0,00" required />
    <Feedback error>{error}</Feedback>
    <FormActions busy={busy} submitLabel={editing ? 'Salvar alterações' : 'Criar orçamento'} onCancel={editing ? onCancel : null} />
  </form>;
}

function GoalForm({ initialData, onDone, onCancel }) {
  const editing = Boolean(initialData);
  const [name, setName] = useState(initialData?.name || '');
  const [target, setTarget] = useState(initialData ? moneyInput(initialData.targetCents) : '');
  const [saved, setSaved] = useState(initialData ? moneyInput(initialData.savedCents) : '0,00');
  const [targetDate, setTargetDate] = useState(initialData?.targetDate || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event) {
    event.preventDefault();
    const targetCents = parseCents(target);
    const savedCents = parseNonNegativeCents(saved);
    if (!targetCents) return setError('Informe um objetivo maior que zero.');
    if (savedCents == null) return setError('Informe o valor já guardado, mesmo que seja zero.');
    setBusy(true);
    setError('');
    try {
      await financeApi.save('goals', initialData?.id || idFor('goal'), {
        name: name.trim(), targetCents, savedCents, ...(targetDate ? { targetDate } : {})
      }, initialData?.revision);
      await onDone(editing ? 'Meta atualizada.' : 'Meta criada.');
    } catch (cause) {
      setError(cause.message || 'Não foi possível salvar a meta.');
    } finally {
      setBusy(false);
    }
  }

  return <form className="entry-form" onSubmit={submit}>
    <FormHeader {...formCardProps(editing, 'Nova meta', 'Editar meta', 'Dê um nome ao plano e acompanhe seu avanço.', 'Atualize o avanço ou a data que você pretende alcançar.', onCancel)} />
    <label htmlFor="goal-name">Qual é a meta?</label>
    <input id="goal-name" name="goal-name" maxLength="80" value={name} onChange={(event) => setName(event.target.value)} placeholder="Ex.: Viagem de férias" required />
    <label htmlFor="goal-target">Valor desejado</label>
    <input id="goal-target" name="goal-target" inputMode="decimal" value={target} onChange={(event) => setTarget(event.target.value)} placeholder="0,00" required />
    <label htmlFor="goal-saved">Já guardei</label>
    <input id="goal-saved" name="goal-saved" inputMode="decimal" value={saved} onChange={(event) => setSaved(event.target.value)} placeholder="0,00" required />
    <label htmlFor="goal-date">Data desejada <span className="optional">(opcional)</span></label>
    <input id="goal-date" name="goal-date" type="date" value={targetDate} onChange={(event) => setTargetDate(event.target.value)} />
    <Feedback error>{error}</Feedback>
    <FormActions busy={busy} submitLabel={editing ? 'Salvar alterações' : 'Criar meta'} onCancel={editing ? onCancel : null} />
  </form>;
}

function DebtForm({ initialData, onDone, onCancel }) {
  const editing = Boolean(initialData);
  const [name, setName] = useState(initialData?.name || '');
  const [balance, setBalance] = useState(initialData ? moneyInput(initialData.balanceCents) : '');
  const [interestRate, setInterestRate] = useState(initialData ? (initialData.interestRateBps / 100).toFixed(2).replace('.', ',') : '0,00');
  const [dueDay, setDueDay] = useState(String(initialData?.dueDay || 10));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event) {
    event.preventDefault();
    const balanceCents = parseNonNegativeCents(balance);
    const interestRateBps = parseRateBps(interestRate);
    if (balanceCents == null) return setError('Informe o saldo pendente, mesmo que seja zero.');
    if (interestRateBps == null) return setError('Informe uma taxa entre 0% e 1.000%.');
    setBusy(true);
    setError('');
    try {
      await financeApi.save('debts', initialData?.id || idFor('debt'), {
        name: name.trim(), balanceCents, interestRateBps, dueDay: Number(dueDay)
      }, initialData?.revision);
      await onDone(editing ? 'Dívida atualizada.' : 'Dívida adicionada.');
    } catch (cause) {
      setError(cause.message || 'Não foi possível salvar a dívida.');
    } finally {
      setBusy(false);
    }
  }

  return <form className="entry-form" onSubmit={submit}>
    <FormHeader {...formCardProps(editing, 'Nova dívida', 'Editar dívida', 'Registre o que falta pagar e a taxa informada no contrato.', 'Atualize o saldo ou as condições desta dívida.', onCancel)} />
    <label htmlFor="debt-name">Nome</label>
    <input id="debt-name" name="debt-name" maxLength="80" value={name} onChange={(event) => setName(event.target.value)} placeholder="Ex.: Financiamento" required />
    <label htmlFor="debt-balance">Saldo pendente</label>
    <input id="debt-balance" name="debt-balance" inputMode="decimal" value={balance} onChange={(event) => setBalance(event.target.value)} placeholder="0,00" required />
    <label htmlFor="debt-interest">Juros ao mês (%)</label>
    <input id="debt-interest" name="debt-interest" inputMode="decimal" value={interestRate} onChange={(event) => setInterestRate(event.target.value)} placeholder="0,00" required />
    <label htmlFor="debt-due-day">Dia de vencimento</label>
    <select id="debt-due-day" name="debt-due-day" value={dueDay} onChange={(event) => setDueDay(event.target.value)}>
      {Array.from({ length: 31 }, (_, index) => <option key={index + 1} value={index + 1}>{index + 1}</option>)}
    </select>
    <Feedback error>{error}</Feedback>
    <FormActions busy={busy} submitLabel={editing ? 'Salvar alterações' : 'Adicionar dívida'} onCancel={editing ? onCancel : null} />
  </form>;
}

function PaymentForm({ accounts, target, onDone, onCancel }) {
  const isCardPayment = target.type === 'cardInvoice';
  const [accountId, setAccountId] = useState(accounts[0]?.id || '');
  const [amount, setAmount] = useState(moneyInput(target.amountCents));
  const [occurredOn, setOccurredOn] = useState(today());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event) {
    event.preventDefault();
    const amountCents = parseCents(amount);
    if (!amountCents || amountCents > target.amountCents) return setError(`Informe um valor entre R$ 0,01 e ${money(target.amountCents)}.`);
    setBusy(true);
    setError('');
    try {
      if (isCardPayment) await financeApi.cardPayment(target.id, accountId, amountCents, occurredOn, target.dueOn);
      else await financeApi.debtPayment(target.id, accountId, amountCents, occurredOn);
      await onDone(isCardPayment ? 'Pagamento da fatura registrado.' : 'Pagamento da dívida registrado.');
    } catch (cause) {
      setError(cause.message || 'Não foi possível registrar o pagamento.');
    } finally {
      setBusy(false);
    }
  }

  if (!accounts.length) return <Empty title="Primeiro, adicione uma conta">O pagamento precisa registrar de onde o dinheiro saiu.<a className="button primary" href="?page=accounts">Adicionar conta</a></Empty>;
  return <form className="entry-form" onSubmit={submit}>
    <div className="entry-form-header"><div><h2>{isCardPayment ? 'Pagar fatura' : 'Pagar dívida'}</h2><p>{target.name} · Em aberto: {money(target.amountCents)}{isCardPayment ? ` · vence em ${dateFormatter.format(new Date(`${target.dueOn}T12:00:00`))}` : ''}</p></div><button type="button" className="text-button" onClick={onCancel}>Cancelar</button></div>
    <p className="inline-note">A saída será registrada na conta escolhida. As compras do cartão não serão somadas novamente aos relatórios.</p>
    <label htmlFor="payment-amount">Valor pago</label>
    <input id="payment-amount" name="payment-amount" inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="0,00" required />
    <label htmlFor="payment-account">Conta de saída</label>
    <select id="payment-account" name="payment-account" value={accountId} onChange={(event) => setAccountId(event.target.value)}>
      {accounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}
    </select>
    <label htmlFor="payment-date">Data do pagamento</label>
    <input id="payment-date" name="payment-date" type="date" value={occurredOn} onChange={(event) => setOccurredOn(event.target.value)} required />
    <Feedback error>{error}</Feedback>
    <FormActions busy={busy} submitLabel="Registrar pagamento" onCancel={onCancel} />
  </form>;
}

function SavingsForm({ initialData, onDone, onCancel }) {
  const editing = Boolean(initialData);
  const [name, setName] = useState(initialData?.name || '');
  const [balance, setBalance] = useState(initialData ? moneyInput(initialData.balanceCents) : '0,00');
  const [target, setTarget] = useState(initialData ? moneyInput(initialData.targetCents) : '0,00');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event) {
    event.preventDefault();
    const balanceCents = parseNonNegativeCents(balance);
    const targetCents = parseNonNegativeCents(target);
    if (balanceCents == null || targetCents == null) return setError('Informe valores válidos, mesmo que sejam zero.');
    setBusy(true);
    setError('');
    try {
      await financeApi.save('savings', initialData?.id || idFor('saving'), { name: name.trim(), balanceCents, targetCents }, initialData?.revision);
      await onDone(editing ? 'Reserva atualizada.' : 'Reserva criada.');
    } catch (cause) {
      setError(cause.message || 'Não foi possível salvar a reserva.');
    } finally {
      setBusy(false);
    }
  }

  return <form className="entry-form" onSubmit={submit}>
    <FormHeader {...formCardProps(editing, 'Nova reserva', 'Editar reserva', 'Separe uma reserva para enxergar seu dinheiro com mais clareza.', 'Atualize o saldo e o valor que você quer manter separado.', onCancel)} />
    <label htmlFor="savings-name">Nome</label>
    <input id="savings-name" name="savings-name" maxLength="80" value={name} onChange={(event) => setName(event.target.value)} placeholder="Ex.: Reserva de emergência" required />
    <label htmlFor="savings-balance">Valor reservado</label>
    <input id="savings-balance" name="savings-balance" inputMode="decimal" value={balance} onChange={(event) => setBalance(event.target.value)} placeholder="0,00" required />
    <label htmlFor="savings-target">Valor desejado</label>
    <input id="savings-target" name="savings-target" inputMode="decimal" value={target} onChange={(event) => setTarget(event.target.value)} placeholder="0,00" required />
    <Feedback error>{error}</Feedback>
    <FormActions busy={busy} submitLabel={editing ? 'Salvar alterações' : 'Criar reserva'} onCancel={editing ? onCancel : null} />
  </form>;
}

function TransactionForm({ accounts, cards, categories, initialData, onDone, onCancel }) {
  const editing = Boolean(initialData);
  const [description, setDescription] = useState(initialData?.description || '');
  const [amount, setAmount] = useState(initialData ? moneyInput(initialData.amountCents || 0) : '');
  const [direction, setDirection] = useState(initialData?.direction || 'expense');
  const [accountId, setAccountId] = useState(initialData?.accountId || accounts[0]?.id || '');
  const [transferAccountId, setTransferAccountId] = useState(initialData?.transferAccountId || accounts.find((account) => account.id !== initialData?.accountId)?.id || '');
  const [cardId, setCardId] = useState(initialData?.cardId || '');
  const [categoryId, setCategoryId] = useState(initialData?.categoryId || '');
  const [occurredOn, setOccurredOn] = useState(initialData?.occurredOn || today());
  const [installments, setInstallments] = useState(String(initialData?.installment?.total || 1));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const matchingCategories = categories.filter((category) => category.type === direction);
  const isInstallmentEdit = Boolean(initialData?.installment);
  const isTransfer = direction === 'transfer';

  function changeDirection(nextDirection) {
    setDirection(nextDirection);
    setCategoryId('');
    if (nextDirection === 'transfer') {
      setCardId('');
      setInstallments('1');
      setTransferAccountId((current) => current && current !== accountId ? current : accounts.find((account) => account.id !== accountId)?.id || '');
    }
  }

  function changeAccount(nextAccountId) {
    setAccountId(nextAccountId);
    if (isTransfer && transferAccountId === nextAccountId) setTransferAccountId(accounts.find((account) => account.id !== nextAccountId)?.id || '');
  }

  async function submit(event) {
    event.preventDefault();
    const amountCents = parseCents(amount);
    if (!amountCents) return setError('Informe um valor maior que zero, como 42,50.');
    const count = Number(installments);
    if (!isTransfer && (!Number.isInteger(count) || count < 1 || count > 120)) return setError('Escolha entre 1 e 120 parcelas.');
    if (isTransfer && (!transferAccountId || transferAccountId === accountId)) return setError('Escolha uma conta de destino diferente da origem.');
    setBusy(true);
    setError('');
    try {
      if (!editing && !isTransfer && count > 1) {
        const transaction = {
          description: description.trim(),
          direction,
          occurredOn,
          accountId,
          ...(categoryId ? { categoryId } : {}),
          ...(cardId ? { cardId } : {})
        };
        await financeApi.installments(transaction, amountCents, count);
        await onDone('Parcelas criadas.');
        return;
      }

      await financeApi.save('transactions', initialData?.id || idFor('transaction'), {
        description: description.trim(),
        amountCents,
        direction,
        occurredOn,
        accountId,
        ...(isTransfer ? { transferAccountId } : {}),
        ...(!isTransfer && categoryId ? { categoryId } : {}),
        ...(!isTransfer && cardId ? { cardId } : {}),
        ...(!isTransfer && initialData?.notes ? { notes: initialData.notes } : {}),
        ...(!isTransfer && initialData?.installment ? { installment: initialData.installment } : {})
      }, initialData?.revision);
      await onDone(editing ? 'Lançamento atualizado.' : isTransfer ? 'Transferência registrada.' : 'Lançamento salvo.');
    } catch (cause) {
      setError(cause.message || 'Não foi possível salvar o lançamento.');
    } finally {
      setBusy(false);
    }
  }

  if (!accounts.length) {
    return <Empty title="Primeiro, adicione uma conta">Assim o lançamento saberá onde seu dinheiro entrou ou saiu.<a className="button primary" href="?page=accounts">Adicionar conta</a></Empty>;
  }

  return (
    <form className="entry-form" onSubmit={submit}>
      <FormHeader {...formCardProps(editing, 'Novo lançamento', 'Editar lançamento', 'Preencha só o necessário. Você poderá detalhar mais depois.', 'Revise valor, data, conta ou categoria deste lançamento.', onCancel)} />
      <fieldset>
        <legend>Que tipo de lançamento é este?</legend>
        <label className="choice"><input type="radio" name="direction" value="expense" checked={direction === 'expense'} onChange={() => changeDirection('expense')} /> Saída</label>
        <label className="choice"><input type="radio" name="direction" value="income" checked={direction === 'income'} onChange={() => changeDirection('income')} /> Entrada</label>
        <label className="choice"><input type="radio" name="direction" value="transfer" checked={isTransfer} onChange={() => changeDirection('transfer')} disabled={accounts.length < 2} /> Transferência</label>
      </fieldset>
      {accounts.length < 2 ? <p className="inline-note">Adicione mais uma conta para registrar transferências.</p> : null}
      <label htmlFor="transaction-description">O que foi?</label>
      <input id="transaction-description" name="transaction-description" maxLength="140" value={description} onChange={(event) => setDescription(event.target.value)} placeholder={isTransfer ? 'Ex.: Reserva mensal' : 'Ex.: Mercado'} required />
      <label htmlFor="transaction-value">{!editing && !isTransfer && Number(installments) > 1 ? 'Valor total da compra' : 'Valor'}</label>
      <input id="transaction-value" name="transaction-value" inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="0,00" required />
      {!isTransfer ? <><label htmlFor="transaction-installments">Parcelas</label>
      <select id="transaction-installments" name="transaction-installments" value={installments} onChange={(event) => setInstallments(event.target.value)} disabled={editing}>
        {Array.from({ length: 12 }, (_, index) => <option key={index + 1} value={index + 1}>{index + 1}x</option>)}
      </select>
      {isInstallmentEdit ? <p className="inline-note">A quantidade de parcelas deste lançamento já foi criada e não pode ser alterada aqui.</p> : null}</> : null}
      <label htmlFor="transaction-date">Data</label>
      <input id="transaction-date" name="transaction-date" type="date" value={occurredOn} onChange={(event) => setOccurredOn(event.target.value)} required />
      <label htmlFor="transaction-account">{isTransfer ? 'Conta de origem' : 'Conta'}</label>
      <select id="transaction-account" name="transaction-account" value={accountId} onChange={(event) => changeAccount(event.target.value)} required>
        {accounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}
      </select>
      {isTransfer ? <><label htmlFor="transaction-transfer-account">Conta de destino</label>
      <select id="transaction-transfer-account" name="transaction-transfer-account" value={transferAccountId} onChange={(event) => setTransferAccountId(event.target.value)} required>
        {accounts.filter((account) => account.id !== accountId).map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}
      </select>
      <p className="inline-note">Este lançamento reduz o saldo da origem e aumenta o saldo do destino.</p></> : <><label htmlFor="transaction-card">Cartão <span className="optional">(opcional)</span></label>
      <select id="transaction-card" name="transaction-card" value={cardId} onChange={(event) => setCardId(event.target.value)}>
        <option value="">Sem cartão</option>
        {cards.map((card) => <option key={card.id} value={card.id}>{card.name}</option>)}
      </select>
      <label htmlFor="transaction-category">Categoria <span className="optional">(opcional)</span></label>
      <select id="transaction-category" name="transaction-category" value={categoryId} onChange={(event) => setCategoryId(event.target.value)}>
        <option value="">Sem categoria</option>
        {matchingCategories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
      </select></>}
      <Feedback error>{error}</Feedback>
      <FormActions busy={busy} submitLabel={editing ? 'Salvar alterações' : isTransfer ? 'Registrar transferência' : 'Salvar lançamento'} onCancel={editing ? onCancel : null} />
    </form>
  );
}

function BudgetAlerts({ snapshots }) {
  const currentMonth = today().slice(0, 7);
  const alerts = snapshots.filter((item) => item.month === currentMonth && item.tone !== 'calm').sort((a, b) => b.percentage - a.percentage);
  if (!alerts.length) return null;
  return (
    <section className="budget-alerts" aria-labelledby="budget-alerts-title" aria-live="polite">
      <div className="section-heading">
        <h2 id="budget-alerts-title">Atenção aos orçamentos</h2>
        <a href="?page=budgets">Ver orçamentos</a>
      </div>
      <ul>
        {alerts.slice(0, 3).map((item) => <li key={item.id} className={`budget-alert ${item.tone}`}><strong>{item.name}</strong><span>{budgetMessage(item)}</span></li>)}
      </ul>
    </section>
  );
}

function dueMessage({ dueOn, daysAway, amountCents }) {
  if (daysAway < 0) return `Venceu há ${Math.abs(daysAway)} ${Math.abs(daysAway) === 1 ? 'dia' : 'dias'} · ${money(amountCents)}.`;
  if (daysAway === 0) return `Vence hoje · ${money(amountCents)}.`;
  return `Vence em ${daysAway} ${daysAway === 1 ? 'dia' : 'dias'} · ${money(amountCents)} · ${dateFormatter.format(new Date(`${dueOn}T12:00:00`))}.`;
}

function DueAlerts({ cards, debts, recurring, transactions }) {
  const alerts = useMemo(() => dueAlerts({ cards, debts, recurring, transactions, referenceDate: today() }), [cards, debts, recurring, transactions]);
  if (!alerts.length) return null;
  return (
    <section className="due-alerts" aria-labelledby="due-alerts-title" aria-live="polite">
      <div className="section-heading"><h2 id="due-alerts-title">Próximos vencimentos</h2><span>Próximos 7 dias</span></div>
      <ul>
        {alerts.slice(0, 5).map((alert) => <li key={alert.id} className={`due-alert ${alert.tone}`}>
          <div><strong>{alert.title}</strong><span>{alert.kind} · {dueMessage(alert)}</span></div>
          <a href={`?page=${alert.page}`}>Ver</a>
        </li>)}
      </ul>
    </section>
  );
}

function insightMessage(insight) {
  if (insight.kind === 'budget') return insight.overageCents ? `Você ultrapassou o limite em ${money(insight.overageCents)}.` : `Você já usou ${insight.percentage}% do limite mensal.`;
  if (insight.kind === 'forecast') return `A projeção indica saldo de ${money(insight.closingBalanceCents)} em ${monthLabel(insight.title)}.`;
  if (insight.daysAway < 0) return `${insight.dueKind} vencido há ${Math.abs(insight.daysAway)} ${Math.abs(insight.daysAway) === 1 ? 'dia' : 'dias'} · ${money(insight.amountCents)}.`;
  if (insight.daysAway === 0) return `${insight.dueKind} vence hoje · ${money(insight.amountCents)}.`;
  return `${insight.dueKind} vence em ${insight.daysAway} ${insight.daysAway === 1 ? 'dia' : 'dias'} · ${money(insight.amountCents)}.`;
}

function insightStatusLabel(status) {
  return status === 'seen' ? 'visto' : status === 'resolved' ? 'resolvido' : 'adiado';
}

function FinancialInsights({ accounts, budgets, cards, debts, recurring, transactions, insightEvents, insightPreferences, onRecordEvent, onSavePreferences }) {
  const calculatedInsights = useMemo(() => financialInsights({ accounts, budgets, cards, debts, recurring, transactions, referenceDate: today() }), [accounts, budgets, cards, debts, recurring, transactions]);
  const insights = useMemo(() => visibleInsights(calculatedInsights, insightPreferences?.preferences, today()), [calculatedInsights, insightPreferences]);
  const [recordingInsightId, setRecordingInsightId] = useState('');
  const [error, setError] = useState('');
  const recentEvents = insightEvents.slice(0, 6);

  async function record(insight, status) {
    setRecordingInsightId(insight.id);
    setError('');
    try {
      const event = await financeApi.save('insight-events', idFor('insight-event'), {
        insightKey: insight.id, kind: insight.kind, title: insight.kind === 'forecast' ? `Fluxo de caixa: ${monthLabel(insight.title)}` : insight.title,
        page: insight.page, status, occurredOn: today()
      });
      onRecordEvent(event);
    } catch (cause) {
      setError(cause.message || 'Não foi possível registrar este insight.');
    } finally {
      setRecordingInsightId('');
    }
  }

  return <section className="financial-insights" aria-labelledby="financial-insights-title" aria-live="polite">
    <div className="section-heading"><div><p className="eyebrow">Próximos passos</p><h2 id="financial-insights-title">Insights para agir agora</h2></div><span>Baseado nos seus dados</span></div>
    {insights.length ? <ul>{insights.map((insight) => <li key={insight.id} className={insight.tone}><div><strong>{insight.kind === 'forecast' ? `Fluxo de caixa: ${monthLabel(insight.title)}` : insight.title}</strong><span>{insightMessage(insight)}</span></div><div className="insight-actions"><a className="mini-button" href={`?page=${insight.page}`}>{insight.action}</a><button type="button" className="text-button" onClick={() => record(insight, 'seen')} disabled={recordingInsightId === insight.id}>Visto</button><button type="button" className="text-button" onClick={() => record(insight, 'postponed')} disabled={recordingInsightId === insight.id}>Adiar</button><button type="button" className="text-button" onClick={() => record(insight, 'resolved')} disabled={recordingInsightId === insight.id}>{recordingInsightId === insight.id ? 'Salvando…' : 'Resolvido'}</button></div></li>)}</ul> : <p className="insights-clear">Nenhuma ação urgente no momento.</p>}
    <Feedback error>{error}</Feedback>
    {recentEvents.length ? <section className="insight-history" aria-labelledby="insight-history-title"><h3 id="insight-history-title">Histórico recente</h3><ol>{recentEvents.map((event) => <li key={event.id}><span><strong>{event.title}</strong><small>Marcado como {insightStatusLabel(event.status)} em {dateFormatter.format(new Date(`${event.occurredOn}T12:00:00`))}</small></span><a className="text-button" href={`?page=${event.page}`}>Ver</a></li>)}</ol></section> : null}
    <InsightPreferencesForm preference={insightPreferences} onSave={onSavePreferences} />
  </section>;
}

function InsightPreferencesForm({ preference, onSave }) {
  const [preferences, setPreferences] = useState(() => copyInsightPreferences(preference?.preferences || DEFAULT_INSIGHT_PREFERENCES));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const labels = { budget: 'Orçamentos', forecast: 'Fluxo de caixa', due: 'Vencimentos' };

  function update(kind, changes) {
    setPreferences((current) => ({ ...current, [kind]: { ...current[kind], ...changes } }));
  }

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const saved = await financeApi.save('insight-preferences', 'insight_preferences', { preferences }, preference?.revision);
      onSave(saved);
      setNotice('Preferências de insights atualizadas.');
    } catch (cause) {
      setError(cause.message || 'Não foi possível salvar as preferências.');
    } finally {
      setBusy(false);
    }
  }

  return <details className="insight-preferences"><summary>Preferências de insights</summary><form onSubmit={submit}><p>Escolha os avisos que quer ver e, se precisar, pause cada tipo até uma data.</p>{INSIGHT_KINDS.map((kind) => <div className="insight-preference-row" key={kind}><label className="choice"><input type="checkbox" checked={preferences[kind].enabled} onChange={(event) => update(kind, { enabled: event.target.checked })} /> {labels[kind]}</label><label htmlFor={`insight-pause-${kind}`}>Pausar até<input id={`insight-pause-${kind}`} name={`insight-pause-${kind}`} type="date" value={preferences[kind].pausedUntil || ''} onChange={(event) => update(kind, { pausedUntil: event.target.value || null })} disabled={!preferences[kind].enabled} /></label></div>)}<Feedback error>{error}</Feedback><Feedback>{notice}</Feedback><button className="button secondary" disabled={busy}>{busy ? 'Salvando…' : 'Salvar preferências'}</button></form></details>;
}

function Overview({ transactions, accounts, cards, categories, budgets, debts, recurring, insightEvents, insightPreferences, onRecordInsightEvent, onSaveInsightPreferences, onEdit, onRequestDelete }) {
  const summary = useMemo(() => transactions.reduce((total, transaction) => ({
    income: total.income + (transaction.direction === 'income' ? transaction.amountCents : 0),
    expense: total.expense + (transaction.direction === 'expense' && !transaction.payment ? transaction.amountCents : 0)
  }), { income: 0, expense: 0 }), [transactions]);
  const snapshots = useMemo(() => budgetSnapshots(budgets, transactions), [budgets, transactions]);
  const balance = [...accountBalances(accounts, transactions).values()].reduce((total, accountBalance) => total + accountBalance, 0);
  return (
    <>
      <section className="page-intro">
        <p className="eyebrow">Visão geral</p>
        <h1>Seu dinheiro, de um jeito fácil de entender.</h1>
        <p>Comece registrando o que entra e o que sai. O resumo aparece aqui.</p>
      </section>
      <section className="summary" aria-label="Resumo financeiro">
        <div><span>Saldo registrado</span><strong>{money(balance)}</strong></div>
        <div><span>Entradas</span><strong className="positive">{money(summary.income)}</strong></div>
        <div><span>Saídas</span><strong className="negative">{money(summary.expense)}</strong></div>
      </section>
      <FinancialInsights accounts={accounts} budgets={budgets} cards={cards} debts={debts} recurring={recurring} transactions={transactions} insightEvents={insightEvents} insightPreferences={insightPreferences} onRecordEvent={onRecordInsightEvent} onSavePreferences={onSaveInsightPreferences} />
      <DueAlerts cards={cards} debts={debts} recurring={recurring} transactions={transactions} />
      <BudgetAlerts snapshots={snapshots} />
      {transactions.length
        ? <TransactionList transactions={transactions.slice(0, 5)} accounts={accounts} cards={cards} categories={categories} onEdit={onEdit} onRequestDelete={onRequestDelete} />
        : <Empty title="Seu resumo começa com o primeiro lançamento">Registre uma entrada, como salário, ou uma saída, como uma compra.<a className="button primary" href="?page=transactions">Adicionar lançamento</a></Empty>}
    </>
  );
}

function monthLabel(month) {
  return new Intl.DateTimeFormat(navigator.language || 'pt-BR', { month: 'short', year: 'numeric' })
    .format(new Date(`${month}-01T12:00:00`));
}

function weekLabel(startsOn, endsOn) {
  const format = new Intl.DateTimeFormat(navigator.language || 'pt-BR', { day: '2-digit', month: 'short' });
  return `${format.format(new Date(`${startsOn}T12:00:00`))} a ${format.format(new Date(`${endsOn}T12:00:00`))}`;
}

function WeeklyReview({ accounts, budgets, cards, debts, recurring, transactions, insightEvents, insightPreferences }) {
  const referenceDate = today();
  const activeInsights = useMemo(() => visibleInsights(financialInsights({ accounts, budgets, cards, debts, recurring, transactions, referenceDate }), insightPreferences?.preferences, referenceDate), [accounts, budgets, cards, debts, recurring, transactions, insightPreferences, referenceDate]);
  const review = useMemo(() => weeklyReview({ transactions, insightEvents, insights: activeInsights, referenceDate }), [transactions, insightEvents, activeInsights, referenceDate]);
  return <section className="weekly-review" aria-labelledby="weekly-review-title">
    <div className="section-heading"><div><p className="eyebrow">Fechamento dos últimos 7 dias</p><h2 id="weekly-review-title">Revisão semanal</h2></div><span>{weekLabel(review.startsOn, review.endsOn)}</span></div>
    <div className="weekly-summary"><div><span>Entradas</span><strong className="positive">{money(review.incomeCents)}</strong></div><div><span>Saídas</span><strong className="negative">{money(review.expenseCents)}</strong></div><div><span>Resultado</span><strong className={review.balanceCents < 0 ? 'negative' : 'positive'}>{money(review.balanceCents)}</strong><small>{review.transactionCount} {review.transactionCount === 1 ? 'lançamento' : 'lançamentos'} no período</small></div></div>
    <div className="weekly-review-grid"><section><h3>Pendências adiadas</h3>{review.postponed.length ? <ul>{review.postponed.map((event) => <li key={event.id}><span><strong>{event.title}</strong><small>Adiado em {dateFormatter.format(new Date(`${event.occurredOn}T12:00:00`))}</small></span><a className="text-button" href={`?page=${event.page}`}>Retomar</a></li>)}</ul> : <p>Nenhuma pendência adiada.</p>}</section><section><h3>Prioridades agora</h3>{review.priorities.length ? <ul>{review.priorities.map((insight) => <li key={insight.id}><span><strong>{insight.kind === 'forecast' ? `Fluxo de caixa: ${monthLabel(insight.title)}` : insight.title}</strong><small>{insightMessage(insight)}</small></span><a className="text-button" href={`?page=${insight.page}`}>{insight.action}</a></li>)}</ul> : <p>Nenhuma prioridade financeira ativa.</p>}</section></div>
  </section>;
}

function MonthlyPlanning({ budgets, categories, goals, transactions, onRefresh }) {
  const referenceDate = today();
  const plan = useMemo(() => monthlyPlanning({ budgets, goals, transactions, referenceDate }), [budgets, goals, transactions, referenceDate]);
  const [pendingBudget, setPendingBudget] = useState(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const categoryNames = new Map(categories.map((category) => [category.id, category.name]));

  async function confirmBudget() {
    if (!pendingBudget) return;
    setBusy(true);
    setNotice('');
    try {
      await financeApi.save('budgets', idFor('budget'), {
        name: `${pendingBudget.name} · ${monthLabel(pendingBudget.month)}`,
        month: pendingBudget.month,
        categoryId: pendingBudget.categoryId,
        limitCents: pendingBudget.suggestedLimitCents
      });
      setPendingBudget(null);
      setNotice('Orçamento do próximo mês criado a partir da sugestão.');
      await onRefresh();
    } catch (cause) {
      setNotice(cause.message || 'Não foi possível criar o orçamento sugerido.');
    } finally {
      setBusy(false);
    }
  }

  if (!plan.budgetSuggestions.length && !plan.goalSuggestions.length) return null;
  return <section className="monthly-planning" aria-labelledby="monthly-planning-title">
    <div className="section-heading"><div><p className="eyebrow">Próximo mês</p><h2 id="monthly-planning-title">Planejamento assistido</h2></div><span>Baseado no ritmo atual</span></div>
    <p>Use estas sugestões como ponto de partida. Nada muda até você confirmar.</p>
    <div className="monthly-planning-grid">
      <section><h3>Orçamentos sugeridos</h3>{plan.budgetSuggestions.length ? <ul>{plan.budgetSuggestions.map((budget) => <li key={budget.id}><span><strong>{categoryNames.get(budget.categoryId) || budget.name}</strong><small>Ritmo projetado: {money(budget.projectedCents)} · limite atual: {money(budget.currentLimitCents)}</small></span><button type="button" className="text-button" onClick={() => setPendingBudget(budget)}>Usar {money(budget.suggestedLimitCents)}</button></li>)}</ul> : <p>Registre mais gastos neste mês para receber sugestões de orçamento.</p>}</section>
      <section><h3>Metas em foco</h3>{plan.goalSuggestions.length ? <ul>{plan.goalSuggestions.map((goal) => <li key={goal.id}><span><strong>{goal.name}</strong><small>Faltam {money(goal.remainingCents)} até {dateFormatter.format(new Date(`${goal.targetDate}T12:00:00`))}.</small></span><b className="positive">{money(goal.monthlyContributionCents)}/mês</b></li>)}</ul> : <p>Adicione uma data às metas para calcular o aporte mensal necessário.</p>}</section>
    </div>
    {pendingBudget ? <section className="planning-confirmation" aria-live="polite"><div><p className="eyebrow">Confirmação</p><h3>Criar orçamento para {monthLabel(pendingBudget.month)}?</h3><p><strong>{categoryNames.get(pendingBudget.categoryId) || pendingBudget.name}</strong> receberá o limite de {money(pendingBudget.suggestedLimitCents)}.</p></div><div className="form-actions"><button type="button" className="button secondary" onClick={() => setPendingBudget(null)} disabled={busy}>Manter sugestão</button><button type="button" className="button primary" onClick={confirmBudget} disabled={busy}>{busy ? 'Criando…' : 'Confirmar orçamento'}</button></div></section> : null}
    <Feedback error={Boolean(notice && notice.includes('Não foi possível'))}>{notice}</Feedback>
  </section>;
}

function Reports({ accounts, budgets, cards, debts, recurring, transactions, categories, goals, insightEvents, insightPreferences, onRefresh }) {
  const [month, setMonth] = useState(() => today().slice(0, 7));
  const report = useMemo(() => monthlyReport(transactions, categories, month), [transactions, categories, month]);
  const evolution = useMemo(() => incomeExpenseEvolution(transactions, month), [transactions, month]);
  const largestEvolutionValue = Math.max(1, ...evolution.flatMap((item) => [item.incomeCents, item.expenseCents]));

  return (
    <section className="reports-page">
      <div className="page-heading">
        <div><p className="eyebrow">Leitura mensal</p><h1>Relatórios</h1></div>
        <label className="report-month" htmlFor="report-month">Mês analisado
          <input id="report-month" type="month" value={month} onChange={(event) => setMonth(event.target.value)} />
        </label>
      </div>
      <p className="report-description">Entradas e saídas consideram apenas lançamentos financeiros. Transferências entre suas contas não alteram este retrato.</p>
      <section className="summary report-summary" aria-label={`Resumo de ${monthLabel(month)}`}>
        <div><span>Entradas</span><strong className="positive">{money(report.incomeCents)}</strong></div>
        <div><span>Saídas</span><strong className="negative">{money(report.expenseCents)}</strong></div>
        <div><span>Resultado do mês</span><strong className={report.balanceCents < 0 ? 'negative' : 'positive'}>{money(report.balanceCents)}</strong></div>
      </section>
      <WeeklyReview accounts={accounts} budgets={budgets} cards={cards} debts={debts} recurring={recurring} transactions={transactions} insightEvents={insightEvents} insightPreferences={insightPreferences} />
      <MonthlyPlanning budgets={budgets} categories={categories} goals={goals} transactions={transactions} onRefresh={onRefresh} />
      <div className="report-grid">
        <section className="report-section" aria-labelledby="report-categories-title">
          <div className="section-heading"><h2 id="report-categories-title">Despesas por categoria</h2><span>{monthLabel(month)}</span></div>
          {report.categories.length ? <ul className="report-categories">
            {report.categories.map((category) => <li key={category.categoryId || 'uncategorized'}>
              <div><strong>{category.name}</strong><span>{category.percentage}% das saídas</span></div>
              <b>{money(category.amountCents)}</b>
              <div className="report-bar" role="progressbar" aria-label={`${category.name}: ${money(category.amountCents)}, ${category.percentage}% das saídas`} aria-valuemin="0" aria-valuemax={report.expenseCents} aria-valuenow={category.amountCents}><span style={{ width: `${category.percentage}%` }} /></div>
            </li>)}
          </ul> : <Empty title="Ainda não há despesas neste mês">Quando você registrar uma saída, ela aparecerá agrupada aqui.</Empty>}
        </section>
        <section className="report-section" aria-labelledby="report-evolution-title">
          <div className="section-heading"><h2 id="report-evolution-title">Evolução de entradas e saídas</h2><span>Últimos 6 meses</span></div>
          <ol className="report-evolution">
            {evolution.map((item) => <li key={item.month}>
              <div className="evolution-values"><span className="income" style={{ height: `${Math.max(3, Math.round((item.incomeCents / largestEvolutionValue) * 100))}%` }} aria-hidden="true" /><span className="expense" style={{ height: `${Math.max(3, Math.round((item.expenseCents / largestEvolutionValue) * 100))}%` }} aria-hidden="true" /></div>
              <strong>{monthLabel(item.month)}</strong>
              <span>Entradas {money(item.incomeCents)} · Saídas {money(item.expenseCents)}</span>
            </li>)}
          </ol>
        </section>
      </div>
    </section>
  );
}

function CashFlowForecast({ accounts, cards, categories, debts, recurring, scenarios, transactions, onRefresh, onScenarioSaved }) {
  const referenceDate = today();
  const [adjustments, setAdjustments] = useState([]);
  const [savedScenarios, setSavedScenarios] = useState(scenarios);
  const [comparisonScenario, setComparisonScenario] = useState(null);
  const forecast = useMemo(() => cashFlowForecast({ accounts, cards, debts, recurring, transactions, referenceDate, scenarioAdjustments: adjustments }), [accounts, cards, debts, recurring, transactions, referenceDate, adjustments]);
  const comparisonForecast = useMemo(() => comparisonScenario ? cashFlowForecast({ accounts, cards, debts, recurring, transactions, referenceDate, scenarioAdjustments: comparisonScenario.adjustments }) : [], [accounts, cards, debts, recurring, transactions, referenceDate, comparisonScenario]);
  const comparison = useMemo(() => scenarioForecastComparison(forecast, comparisonForecast), [forecast, comparisonForecast]);
  return <section className="forecast-section" aria-labelledby="forecast-title">
    <div className="section-heading"><div><p className="eyebrow">Próximos 3 meses</p><h2 id="forecast-title">Projeção de fluxo de caixa</h2></div><span>Saldo combinado das contas</span></div>
    <p>Considera recorrentes, faturas abertas e o saldo pendente das dívidas no mês do vencimento. Novas compras no cartão não entram até serem registradas.</p>
    <ScenarioControls accounts={accounts} categories={categories} adjustments={adjustments} scenarios={savedScenarios} comparisonScenario={comparisonScenario} comparison={comparison} onAdd={(adjustment) => setAdjustments((current) => [...current, adjustment])} onUpdate={(id, changes) => setAdjustments((current) => updateScenarioAdjustment(current, id, changes))} onRemove={(id) => setAdjustments((current) => current.filter((adjustment) => adjustment.id !== id))} onClear={() => setAdjustments([])} onSaveScenario={(scenario) => { setSavedScenarios((current) => [scenario, ...current]); onScenarioSaved(scenario); }} onLoadScenario={(scenario) => { setAdjustments(scenario.adjustments.map((adjustment) => ({ ...adjustment, id: crypto.randomUUID() }))); setComparisonScenario(null); }} onCompareScenario={setComparisonScenario} onClearComparison={() => setComparisonScenario(null)} onRefresh={onRefresh} />
    <ol className="forecast-list">
      {forecast.map((month) => <li key={month.month} className={month.closingBalanceCents < 0 ? 'danger' : ''}>
        <div><strong>{monthLabel(month.month)}</strong><span>Começa com {money(month.openingBalanceCents)}</span></div>
        <div className="forecast-values"><span>Entradas <b className="positive">{money(month.incomeCents)}</b></span>{month.scenarioIncomeCents ? <span>Cenário: entrada <b className="positive">{money(month.scenarioIncomeCents)}</b></span> : null}<span>Recorrentes <b className="negative">{money(month.recurringExpenseCents)}</b></span>{month.scenarioExpenseCents ? <span>Cenário: saída <b className="negative">{money(month.scenarioExpenseCents)}</b></span> : null}<span>Faturas <b className="negative">{money(month.cardPaymentCents)}</b></span><span>Dívidas <b className="negative">{money(month.debtPaymentCents)}</b></span></div>
        <b className={month.closingBalanceCents < 0 ? 'negative' : 'positive'}>Previsto: {money(month.closingBalanceCents)}</b>
      </li>)}
    </ol>
  </section>;
}

function ScenarioControls({ accounts, categories, adjustments, scenarios, comparisonScenario, comparison, onAdd, onUpdate, onRemove, onClear, onSaveScenario, onLoadScenario, onCompareScenario, onClearComparison, onRefresh }) {
  const [description, setDescription] = useState('');
  const [type, setType] = useState('expense');
  const [amount, setAmount] = useState('');
  const [error, setError] = useState('');
  const [promotion, setPromotion] = useState(null);
  const [editingAdjustment, setEditingAdjustment] = useState(null);
  const [notice, setNotice] = useState('');

  function submit(event) {
    event.preventDefault();
    const amountCents = parseCents(amount);
    if (!amountCents) return setError('Informe um valor mensal maior que zero.');
    onAdd({ id: crypto.randomUUID(), description: description.trim() || (type === 'income' ? 'Nova entrada' : 'Nova saída'), type, amountCents });
    setDescription('');
    setAmount('');
    setError('');
    setNotice('');
  }

  function finishPromotion(id, message) {
    removeAdjustment(id);
    setPromotion(null);
    setNotice(message);
    onRefresh().catch(() => null);
  }

  function removeAdjustment(id) {
    onRemove(id);
    if (editingAdjustment?.id === id) setEditingAdjustment(null);
    if (promotion?.adjustment.id === id) setPromotion(null);
  }

  function clearAdjustments() {
    onClear();
    setEditingAdjustment(null);
    setPromotion(null);
  }

  function saveAdjustment(changes) {
    onUpdate(editingAdjustment.id, changes);
    setEditingAdjustment(null);
    setNotice('Cenário atualizado na projeção.');
  }

  return <section className="scenario-panel" aria-labelledby="scenario-title">
    <div><h3 id="scenario-title">Simular mudanças mensais</h3><p>Estes ajustes existem só nesta visualização e desaparecem ao recarregar a página.</p></div>
    <form onSubmit={submit}>
      <label htmlFor="scenario-description">Descrição <span className="optional">(opcional)</span></label>
      <input id="scenario-description" name="scenario-description" maxLength="80" value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Ex.: Freelance ou cortar delivery" />
      <label htmlFor="scenario-type">Efeito mensal</label>
      <select id="scenario-type" name="scenario-type" value={type} onChange={(event) => setType(event.target.value)}><option value="expense">Nova saída</option><option value="income">Nova entrada</option></select>
      <label htmlFor="scenario-amount">Valor mensal</label>
      <input id="scenario-amount" name="scenario-amount" inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="0,00" required />
      <Feedback error>{error}</Feedback>
      <button className="button secondary">Aplicar cenário</button>
    </form>
    {adjustments.length ? <><ul className="scenario-list">{adjustments.map((adjustment) => <li key={adjustment.id}><span><strong>{adjustment.description}</strong>{adjustment.type === 'income' ? 'Entrada mensal' : 'Saída mensal'}</span><b className={adjustment.type === 'income' ? 'positive' : 'negative'}>{adjustment.type === 'income' ? '+' : '−'}{money(adjustment.amountCents)}</b><div className="scenario-actions"><button type="button" className="mini-button" onClick={() => { setEditingAdjustment(adjustment); setPromotion(null); setNotice(''); }}>Editar</button><button type="button" className="mini-button" onClick={() => { setPromotion({ adjustment, target: 'transaction' }); setEditingAdjustment(null); setNotice(''); }}>Registrar uma vez</button><button type="button" className="mini-button" onClick={() => { setPromotion({ adjustment, target: 'recurring' }); setEditingAdjustment(null); setNotice(''); }}>Programar mensalmente</button><button type="button" className="text-button" onClick={() => removeAdjustment(adjustment.id)}>Remover</button></div></li>)}</ul><button type="button" className="text-button" onClick={clearAdjustments}>Limpar cenários</button></> : null}
    {editingAdjustment ? <ScenarioEditForm key={editingAdjustment.id} adjustment={editingAdjustment} onCancel={() => setEditingAdjustment(null)} onSave={saveAdjustment} /> : null}
    {promotion ? <ScenarioPromotionForm promotion={promotion} accounts={accounts} categories={categories} onCancel={() => setPromotion(null)} onConverted={finishPromotion} /> : null}
    <ScenarioLibrary adjustments={adjustments} scenarios={scenarios} comparisonScenario={comparisonScenario} comparison={comparison} onSave={onSaveScenario} onLoad={onLoadScenario} onCompare={onCompareScenario} onClearComparison={onClearComparison} />
    <Feedback>{notice}</Feedback>
  </section>;
}

function ScenarioLibrary({ adjustments, scenarios, comparisonScenario, comparison, onSave, onLoad, onCompare, onClearComparison }) {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const canSave = adjustments.length > 0;

  async function submit(event) {
    event.preventDefault();
    if (!canSave) return setError('Adicione pelo menos um ajuste antes de salvar o cenário.');
    if (!name.trim()) return setError('Dê um nome para reconhecer este cenário depois.');
    setBusy(true);
    setError('');
    try {
      const scenario = await financeApi.save('scenarios', idFor('scenario'), {
        name: name.trim(), adjustments: adjustments.map(({ description, type, amountCents }) => ({ description, type, amountCents }))
      });
      onSave(scenario);
      setName('');
    } catch (cause) {
      setError(cause.message || 'Não foi possível salvar o cenário.');
    } finally {
      setBusy(false);
    }
  }

  return <section className="scenario-library" aria-labelledby="scenario-library-title">
    <div><h4 id="scenario-library-title">Cenários salvos</h4><p>Salve a projeção atual para retomá-la ou compará-la depois.</p></div>
    <form onSubmit={submit}><label htmlFor="saved-scenario-name">Nome do cenário</label><input id="saved-scenario-name" name="saved-scenario-name" maxLength="80" value={name} onChange={(event) => setName(event.target.value)} placeholder="Ex.: Com novo cliente" required /><Feedback error>{error}</Feedback><button className="button secondary" disabled={busy || !canSave}>{busy ? 'Salvando…' : 'Salvar cenário atual'}</button></form>
    {scenarios.length ? <ul className="saved-scenario-list">{scenarios.map((scenario) => <li key={scenario.id}><span><strong>{scenario.name}</strong>{scenario.adjustments.length} {scenario.adjustments.length === 1 ? 'ajuste mensal' : 'ajustes mensais'}</span><div className="scenario-actions"><button type="button" className="mini-button" onClick={() => onLoad(scenario)}>Carregar</button><button type="button" className="mini-button" onClick={() => onCompare(scenario)}>{comparisonScenario?.id === scenario.id ? 'Comparando' : 'Comparar'}</button></div></li>)}</ul> : <p className="scenario-library-empty">Nenhum cenário salvo ainda.</p>}
    {comparisonScenario ? <section className="scenario-comparison" aria-live="polite"><div><p className="eyebrow">Comparação</p><h4>{comparisonScenario.name} x projeção aberta</h4></div><button type="button" className="text-button" onClick={onClearComparison}>Fechar comparação</button><ul>{comparison.map((month) => <li key={month.month}><span>{monthLabel(month.month)}<small>Aberta: {money(month.activeClosingBalanceCents)} · Salva: {money(month.savedClosingBalanceCents)}</small></span><b className={month.closingBalanceDeltaCents >= 0 ? 'positive' : 'negative'}>{month.closingBalanceDeltaCents >= 0 ? '+' : '−'}{money(Math.abs(month.closingBalanceDeltaCents))}</b></li>)}</ul></section> : null}
  </section>;
}

function ScenarioEditForm({ adjustment, onCancel, onSave }) {
  const [description, setDescription] = useState(adjustment.description);
  const [type, setType] = useState(adjustment.type);
  const [amount, setAmount] = useState(moneyInput(adjustment.amountCents));
  const [error, setError] = useState('');

  function submit(event) {
    event.preventDefault();
    const amountCents = parseCents(amount);
    if (!amountCents) return setError('Informe um valor mensal maior que zero.');
    onSave({ description: description.trim() || (type === 'income' ? 'Nova entrada' : 'Nova saída'), type, amountCents });
  }

  return <form className="scenario-edit" onSubmit={submit} aria-labelledby="scenario-edit-title">
    <p className="eyebrow">Edição do cenário</p>
    <h4 id="scenario-edit-title">Ajustar mudança mensal</h4>
    <label htmlFor="scenario-edit-description">Descrição</label>
    <input id="scenario-edit-description" name="scenario-edit-description" maxLength="80" value={description} onChange={(event) => setDescription(event.target.value)} required />
    <label htmlFor="scenario-edit-type">Efeito mensal</label>
    <select id="scenario-edit-type" name="scenario-edit-type" value={type} onChange={(event) => setType(event.target.value)}><option value="expense">Nova saída</option><option value="income">Nova entrada</option></select>
    <label htmlFor="scenario-edit-amount">Valor mensal</label>
    <input id="scenario-edit-amount" name="scenario-edit-amount" inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} required />
    <Feedback error>{error}</Feedback>
    <div className="form-actions"><button type="button" className="button secondary" onClick={onCancel}>Cancelar edição</button><button className="button primary">Salvar cenário</button></div>
  </form>;
}

function ScenarioPromotionForm({ promotion, accounts, categories, onCancel, onConverted }) {
  const { adjustment, target } = promotion;
  const recurring = target === 'recurring';
  const [accountId, setAccountId] = useState(accounts[0]?.id || '');
  const [categoryId, setCategoryId] = useState('');
  const [occurredOn, setOccurredOn] = useState(today());
  const [dayOfMonth, setDayOfMonth] = useState(String(new Date(`${today()}T12:00:00`).getDate()));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const matchingCategories = categories.filter((category) => category.type === adjustment.type);

  async function submit(event) {
    event.preventDefault();
    if (!accountId) return setError('Escolha a conta deste lançamento.');
    setBusy(true);
    setError('');
    try {
      const data = scenarioConversionPayload(adjustment, target, { accountId, categoryId, occurredOn, dayOfMonth: Number(dayOfMonth) });
      await financeApi.save(recurring ? 'recurring' : 'transactions', idFor(recurring ? 'recurring' : 'transaction'), data);
      onConverted(adjustment.id, recurring ? 'Lançamento recorrente criado. O cenário foi removido da projeção.' : 'Lançamento registrado. O cenário foi removido da projeção.');
    } catch (cause) {
      setError(cause.message || 'Não foi possível confirmar o lançamento.');
    } finally {
      setBusy(false);
    }
  }

  if (!accounts.length) return <section className="scenario-confirmation"><h4>Confirmação necessária</h4><p>Adicione uma conta antes de transformar este cenário em lançamento real.</p><button type="button" className="button secondary" onClick={onCancel}>Voltar ao cenário</button></section>;

  return <form className="scenario-confirmation" onSubmit={submit} aria-labelledby="scenario-confirmation-title">
    <p className="eyebrow">Confirmação necessária</p>
    <h4 id="scenario-confirmation-title">{recurring ? 'Programar lançamento mensal' : 'Registrar lançamento único'}</h4>
    <p><strong>{adjustment.description}</strong> será salvo como {adjustment.type === 'income' ? 'entrada' : 'saída'} de {money(adjustment.amountCents)}{recurring ? ' todos os meses.' : '.'}</p>
    <label htmlFor="scenario-promotion-account">Conta</label>
    <select id="scenario-promotion-account" name="scenario-promotion-account" value={accountId} onChange={(event) => setAccountId(event.target.value)}>{accounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}</select>
    <label htmlFor="scenario-promotion-category">Categoria <span className="optional">(opcional)</span></label>
    <select id="scenario-promotion-category" name="scenario-promotion-category" value={categoryId} onChange={(event) => setCategoryId(event.target.value)}><option value="">Sem categoria</option>{matchingCategories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select>
    {recurring ? <><label htmlFor="scenario-promotion-day">Dia mensal</label><select id="scenario-promotion-day" name="scenario-promotion-day" value={dayOfMonth} onChange={(event) => setDayOfMonth(event.target.value)}>{Array.from({ length: 31 }, (_, index) => <option key={index + 1} value={index + 1}>{index + 1}</option>)}</select><label htmlFor="scenario-promotion-start">Começar em</label><input id="scenario-promotion-start" name="scenario-promotion-start" type="date" value={occurredOn} onChange={(event) => setOccurredOn(event.target.value)} required /></> : <><label htmlFor="scenario-promotion-date">Data</label><input id="scenario-promotion-date" name="scenario-promotion-date" type="date" value={occurredOn} onChange={(event) => setOccurredOn(event.target.value)} required /></>}
    <Feedback error>{error}</Feedback>
    <div className="form-actions"><button type="button" className="button secondary" onClick={onCancel} disabled={busy}>Manter como cenário</button><button className="button primary" disabled={busy}>{busy ? 'Confirmando…' : recurring ? 'Confirmar e programar' : 'Confirmar lançamento'}</button></div>
  </form>;
}

function TransactionFilters({ filters, accounts, cards, categories, resultCount, onChange, onClear }) {
  const hasFilters = Object.values(filters).some(Boolean);
  return (
    <section className="transaction-filters" aria-labelledby="transaction-filters-title">
      <div className="section-heading">
        <h2 id="transaction-filters-title">Encontre um lançamento</h2>
        {hasFilters ? <button type="button" className="text-button" onClick={onClear}>Limpar filtros</button> : null}
      </div>
      <div className="filter-grid">
        <label htmlFor="transaction-search">Buscar
          <input id="transaction-search" name="transaction-search" type="search" autoComplete="off" value={filters.search} onChange={(event) => onChange('search', event.target.value)} placeholder="Ex.: Mercado" />
        </label>
        <label htmlFor="transaction-month">Mês
          <input id="transaction-month" name="transaction-month" type="month" value={filters.month} onChange={(event) => onChange('month', event.target.value)} />
        </label>
        <label htmlFor="transaction-category-filter">Categoria
          <select id="transaction-category-filter" name="transaction-category-filter" value={filters.categoryId} onChange={(event) => onChange('categoryId', event.target.value)}>
            <option value="">Todas as categorias</option>
            {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
          </select>
        </label>
        <label htmlFor="transaction-account-filter">Conta
          <select id="transaction-account-filter" name="transaction-account-filter" value={filters.accountId} onChange={(event) => onChange('accountId', event.target.value)}>
            <option value="">Todas as contas</option>
            {accounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}
          </select>
        </label>
        <label htmlFor="transaction-card-filter">Cartão
          <select id="transaction-card-filter" name="transaction-card-filter" value={filters.cardId} onChange={(event) => onChange('cardId', event.target.value)}>
            <option value="">Todos os cartões</option>
            {cards.map((card) => <option key={card.id} value={card.id}>{card.name}</option>)}
          </select>
        </label>
      </div>
      <p className="filter-count" aria-live="polite">{resultCount} {resultCount === 1 ? 'lançamento encontrado' : 'lançamentos encontrados'}.</p>
    </section>
  );
}

function TransactionList({ transactions, accounts, cards, categories = [], filters, onFilterChange, onClearFilters, onEdit, onRequestDelete }) {
  const accountNames = new Map(accounts.map((item) => [item.id, item.name]));
  const cardNames = new Map(cards.map((item) => [item.id, item.name]));
  const categoryNames = new Map(categories.map((item) => [item.id, item.name]));
  const visibleTransactions = filters ? filterTransactions(transactions, filters) : filterTransactions(transactions);
  const filtered = Boolean(filters);

  return (
    <section className="list-section">
      <div className="section-heading">
        <h2>{filtered ? 'Lançamentos' : 'Lançamentos recentes'}</h2>
        {!filtered ? <a href="?page=transactions">Ver todos</a> : null}
      </div>
      {filtered ? <TransactionFilters filters={filters} accounts={accounts} cards={cards} categories={categories} resultCount={visibleTransactions.length} onChange={onFilterChange} onClear={onClearFilters} /> : null}
      {visibleTransactions.length ? <ul className="records">
        {visibleTransactions.map((transaction) => (
          <li key={transaction.id}>
            <div className="record-main">
              <strong>{transaction.description}</strong>
              <span>
                {transaction.payment
                  ? `${transaction.payment.type === 'debt' ? 'Pagamento de dívida' : 'Pagamento de fatura'} · ${accountNames.get(transaction.accountId) || 'Sem conta'} · ${dateFormatter.format(new Date(`${transaction.occurredOn}T12:00:00`))}`
                  : transaction.direction === 'transfer'
                  ? `Transferência · ${accountNames.get(transaction.accountId) || 'Sem origem'} → ${accountNames.get(transaction.transferAccountId) || 'Sem destino'} · ${dateFormatter.format(new Date(`${transaction.occurredOn}T12:00:00`))}`
                  : `${categoryNames.get(transaction.categoryId) || 'Sem categoria'} · ${cardNames.get(transaction.cardId) || accountNames.get(transaction.accountId) || 'Sem conta'} · ${dateFormatter.format(new Date(`${transaction.occurredOn}T12:00:00`))}`}
              </span>
            </div>
            <div className="record-side">
              <b className={transaction.direction === 'income' ? 'positive' : transaction.direction === 'expense' ? 'negative' : ''}>{transaction.direction === 'transfer' ? `↔ ${money(transaction.amountCents)}` : `${transaction.direction === 'income' ? '+' : '−'}${money(transaction.amountCents)}`}</b>
              <RecordActions label={transaction.description} onEdit={transaction.payment ? null : () => onEdit('transactions', transaction)} onDelete={() => onRequestDelete('transactions', transaction)} />
            </div>
          </li>
        ))}
      </ul> : <p className="filter-empty">Nenhum lançamento corresponde a estes filtros. Tente ampliar a busca ou limpar os filtros.</p>}
    </section>
  );
}

function ReconciliationPanel({ targetType, targets, calculatedBalances, reconciliations, onReconciled, onResolved }) {
  const targetLabel = targetType === 'account' ? 'conta' : 'cartão';
  const [targetId, setTargetId] = useState(targets[0]?.id || '');
  const [statementBalance, setStatementBalance] = useState('');
  const [referenceDate, setReferenceDate] = useState(today());
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [pendingAdjustment, setPendingAdjustment] = useState(null);
  const [adjusting, setAdjusting] = useState(false);
  useEffect(() => {
    if (!targets.some((target) => target.id === targetId)) setTargetId(targets[0]?.id || '');
  }, [targetId, targets]);

  const calculatedBalanceCents = calculatedBalances.get(targetId) || 0;
  const statementBalanceCents = parseSignedCents(statementBalance);
  const status = statementBalanceCents == null ? null : reconciliationStatus(statementBalanceCents, calculatedBalanceCents);
  const history = useMemo(() => reconciliationHistory(reconciliations, targetType, targetId).slice(0, 3), [reconciliations, targetId, targetType]);

  async function submit(event) {
    event.preventDefault();
    if (statementBalanceCents == null || !targetId) return setError('Informe o valor que aparece no extrato.');
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const saved = await financeApi.save('reconciliations', idFor('reconciliation'), {
        targetType, targetId, referenceDate, statementBalanceCents, calculatedBalanceCents,
        differenceCents: status.differenceCents, ...(notes.trim() ? { notes: notes.trim() } : {})
      });
      onReconciled(saved);
      setStatementBalance('');
      setNotes('');
      setNotice(status.differenceCents === 0 ? 'Conferência registrada: os valores batem.' : 'Conferência registrada com divergência para revisar.');
    } catch (cause) {
      setError(cause.message || 'Não foi possível registrar a conferência.');
    } finally {
      setBusy(false);
    }
  }

  async function confirmAdjustment() {
    if (!pendingAdjustment) return;
    setAdjusting(true);
    setError('');
    try {
      const result = await financeApi.reconciliationAdjustment(pendingAdjustment.id);
      onResolved(result);
      setPendingAdjustment(null);
      setNotice('Ajuste criado e divergência marcada como resolvida.');
    } catch (cause) {
      setError(cause.message || 'Não foi possível criar o ajuste.');
    } finally {
      setAdjusting(false);
    }
  }

  return <section className="reconciliation-panel" aria-labelledby={`reconciliation-${targetType}-title`}>
    <div className="section-heading"><div><p className="eyebrow">Conferência</p><h2 id={`reconciliation-${targetType}-title`}>Conciliar {targetType === 'account' ? 'contas' : 'faturas'}</h2></div></div>
    <p>Compare o valor registrado com o extrato. A conferência não cria nem altera lançamentos.</p>
    <form onSubmit={submit}>
      <label htmlFor={`reconciliation-${targetType}-target`}>{targetType === 'account' ? 'Conta' : 'Cartão'}<select id={`reconciliation-${targetType}-target`} name={`reconciliation-${targetType}-target`} autoComplete="off" value={targetId} onChange={(event) => setTargetId(event.target.value)}>{targets.map((target) => <option key={target.id} value={target.id}>{target.name}</option>)}</select></label>
      <div className="reconciliation-values"><span>Valor registrado<strong>{money(calculatedBalanceCents)}</strong></span><span>Diferença<strong className={status?.tone === 'divergent' ? 'negative' : 'positive'}>{status ? money(status.differenceCents) : '—'}</strong></span></div>
      <label htmlFor={`reconciliation-${targetType}-statement`}>Valor no extrato<input id={`reconciliation-${targetType}-statement`} name={`reconciliation-${targetType}-statement`} autoComplete="off" inputMode="decimal" value={statementBalance} onChange={(event) => setStatementBalance(event.target.value)} placeholder="0,00" required /></label>
      <label htmlFor={`reconciliation-${targetType}-date`}>Data do extrato<input id={`reconciliation-${targetType}-date`} name={`reconciliation-${targetType}-date`} autoComplete="off" type="date" value={referenceDate} onChange={(event) => setReferenceDate(event.target.value)} required /></label>
      <label className="reconciliation-notes" htmlFor={`reconciliation-${targetType}-notes`}>Observação <span className="optional">(opcional)</span><input id={`reconciliation-${targetType}-notes`} name={`reconciliation-${targetType}-notes`} autoComplete="off" maxLength="500" value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Ex.: tarifa ainda não lançada" /></label>
      <Feedback error>{error}</Feedback>
      <button className="button primary" disabled={busy}>{busy ? 'Registrando…' : `Registrar conferência da ${targetLabel}`}</button>
    </form>
    <Feedback>{notice}</Feedback>
    {pendingAdjustment ? <section className="reconciliation-adjustment" aria-live="polite"><p className="eyebrow">Confirmação</p><h3>Criar ajuste de {pendingAdjustment.differenceCents > 0 ? 'entrada' : 'saída'}?</h3><p>Será criado um lançamento de <strong>{money(Math.abs(pendingAdjustment.differenceCents))}</strong> em {dateFormatter.format(new Date(`${pendingAdjustment.referenceDate}T12:00:00`))}. A divergência ficará marcada como resolvida.</p><div className="form-actions"><button type="button" className="button secondary" onClick={() => setPendingAdjustment(null)} disabled={adjusting}>Manter divergência</button><button type="button" className="button primary" onClick={confirmAdjustment} disabled={adjusting}>{adjusting ? 'Criando…' : 'Confirmar ajuste'}</button></div></section> : null}
    {history.length ? <ol className="reconciliation-history">{history.map((item) => <li key={item.id} className={item.resolutionTransactionId || item.differenceCents === 0 ? 'matched' : 'divergent'}><span><strong>{item.resolutionTransactionId ? 'Ajuste criado' : item.differenceCents === 0 ? 'Valores conferem' : 'Divergência registrada'}</strong><small>{dateFormatter.format(new Date(`${item.referenceDate}T12:00:00`))}{item.resolvedOn ? ` · resolvida em ${dateFormatter.format(new Date(`${item.resolvedOn}T12:00:00`))}` : item.notes ? ` · ${item.notes}` : ''}</small></span><div className="reconciliation-actions"><b>{item.differenceCents === 0 ? 'OK' : money(item.differenceCents)}</b>{!item.resolutionTransactionId && item.differenceCents !== 0 && targetType === 'account' ? <button type="button" className="mini-button" onClick={() => setPendingAdjustment(item)}>Corrigir diferença</button> : null}{!item.resolutionTransactionId && item.differenceCents !== 0 && targetType === 'card' ? <a className="text-button" href={`?page=transactions&card=${item.targetId}`}>Revisar lançamentos</a> : null}</div></li>)}</ol> : null}
  </section>;
}

function StatementImport({ accounts, transactions, onImported }) {
  const [accountId, setAccountId] = useState(accounts[0]?.id || '');
  const [entries, setEntries] = useState([]);
  const [selectedIndexes, setSelectedIndexes] = useState(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  useEffect(() => {
    if (!accounts.some((account) => account.id === accountId)) setAccountId(accounts[0]?.id || '');
  }, [accountId, accounts]);

  const preview = useMemo(() => statementImportPreview(entries, transactions, accountId), [accountId, entries, transactions]);
  useEffect(() => {
    setSelectedIndexes(new Set(preview.flatMap((item, index) => item.match ? [] : [index])));
  }, [preview]);

  async function loadFile(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) return setError('Escolha um arquivo de até 2 MB.');
    setError('');
    setNotice('');
    try {
      const parsed = parseStatementFile(file.name, await file.text());
      if (!parsed.length) return setError('Não encontramos movimentos válidos. Use um CSV com Data, Descrição e Valor ou um OFX.');
      setEntries(parsed.slice(0, 100));
      setNotice(parsed.length > 100 ? 'Mostrando os primeiros 100 movimentos para uma importação segura.' : `${parsed.length} movimentos encontrados.`);
    } catch {
      setError('Não foi possível ler este arquivo.');
    }
  }

  function toggle(index) {
    setSelectedIndexes((current) => {
      const next = new Set(current);
      if (next.has(index)) next.delete(index); else next.add(index);
      return next;
    });
  }

  async function importSelected() {
    const selected = preview.filter((_, index) => selectedIndexes.has(index));
    if (!selected.length) return setError('Selecione ao menos um movimento para importar.');
    setBusy(true);
    setError('');
    const created = [];
    try {
      for (const { entry } of selected) {
        const transaction = await financeApi.save('transactions', idFor('transaction'), {
          description: entry.description,
          amountCents: Math.abs(entry.amountCents),
          direction: entry.amountCents > 0 ? 'income' : 'expense',
          occurredOn: entry.occurredOn,
          accountId
        });
        created.push(transaction);
      }
      onImported(created);
      setEntries([]);
      setSelectedIndexes(new Set());
      setNotice(`${created.length} ${created.length === 1 ? 'movimento importado' : 'movimentos importados'} com sucesso.`);
    } catch (cause) {
      if (created.length) onImported(created);
      setError(`${created.length} movimento(s) importado(s). ${cause.message || 'Não foi possível concluir os demais.'}`);
    } finally {
      setBusy(false);
    }
  }

  return <section className="statement-import" aria-labelledby="statement-import-title">
    <div className="section-heading"><div><p className="eyebrow">Extrato</p><h2 id="statement-import-title">Importar OFX ou CSV</h2></div></div>
    <p>Os movimentos são lidos no seu navegador. Possíveis duplicidades ficam desmarcadas para sua revisão.</p>
    <label htmlFor="statement-import-account">Conta de destino<select id="statement-import-account" name="statement-import-account" autoComplete="off" value={accountId} onChange={(event) => setAccountId(event.target.value)}>{accounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}</select></label>
    <label className="file-input" htmlFor="statement-import-file">Arquivo do extrato<input id="statement-import-file" name="statement-import-file" type="file" accept=".csv,.ofx,.qfx,text/csv,application/x-ofx" onChange={loadFile} /></label>
    <Feedback error>{error}</Feedback>
    <Feedback>{notice}</Feedback>
    {preview.length ? <><ul className="statement-preview">{preview.map((item, index) => <li key={`${item.entry.occurredOn}_${item.entry.description}_${index}`}><label><input type="checkbox" checked={selectedIndexes.has(index)} onChange={() => toggle(index)} aria-label={`Importar ${item.entry.description}`} /><span><strong>{item.entry.description}</strong><small>{dateFormatter.format(new Date(`${item.entry.occurredOn}T12:00:00`))}{item.match ? ` · possível duplicidade: ${item.match.description}` : ' · novo movimento'}</small></span></label><b className={item.entry.amountCents > 0 ? 'positive' : 'negative'}>{money(item.entry.amountCents)}</b></li>)}</ul><button type="button" className="button primary" onClick={importSelected} disabled={busy}>{busy ? 'Importando…' : `Importar ${selectedIndexes.size} selecionado(s)`}</button></> : null}
  </section>;
}

function AccountList({ accounts, transactions, reconciliations, onEdit, onRequestDelete, onReconciled, onResolved, onImported }) {
  const balances = accountBalances(accounts, transactions);
  if (!accounts.length) return <Empty title="Nenhuma conta por enquanto">Adicione a conta principal para começar a organizar seu dinheiro.</Empty>;
  return <><ul className="resource-list">{accounts.map((account) => <li key={account.id}><div className="record-main"><strong>{account.name}</strong><span>{account.kind === 'cash' ? 'Dinheiro' : account.kind === 'investment' ? 'Investimento' : 'Conta bancária'}</span></div><div className="record-side"><b>{money(balances.get(account.id))}</b><RecordActions label={account.name} onEdit={() => onEdit('accounts', account)} onDelete={() => onRequestDelete('accounts', account)} /></div></li>)}</ul><StatementImport accounts={accounts} transactions={transactions} onImported={onImported} /><ReconciliationPanel targetType="account" targets={accounts} calculatedBalances={balances} reconciliations={reconciliations} onReconciled={onReconciled} onResolved={onResolved} /></>;
}

function CardList({ cards, transactions, reconciliations, onEdit, onRequestDelete, onPay, onReconciled }) {
  const referenceDate = today();
  const snapshots = useMemo(() => cardInvoiceSnapshots(cards, transactions, referenceDate), [cards, transactions, referenceDate]);
  const invoiceBalances = new Map(snapshots.map((card) => [card.id, card.invoiceCents]));
  return cards.length ? <><ul className="resource-list card-list">{snapshots.map((card) => <li key={card.id} className={`card-row ${card.tone}`}><div className="record-main"><strong>{card.name}</strong><span>Fecha em {dateFormatter.format(new Date(`${card.closesOn}T12:00:00`))} · vence em {dateFormatter.format(new Date(`${card.dueOn}T12:00:00`))}</span><span className="card-invoice">Fatura atual: {money(card.invoiceCents)}{card.paidCents ? ` · pago ${money(card.paidCents)}` : ''} · {card.purchaseCount} {card.purchaseCount === 1 ? 'compra' : 'compras'} · {cardInvoiceMessage(card)}</span><ProgressMeter current={card.invoiceCents} target={card.limitCents} tone={card.tone} label={`Cartão ${card.name}: ${card.percentage}% do limite do ciclo utilizado`} /></div><div className="record-side"><b className={card.tone === 'danger' ? 'negative' : ''}>{money(card.availableCents)}</b>{card.invoiceCents > 0 ? <button type="button" className="mini-button" onClick={() => onPay({ type: 'cardInvoice', id: card.id, name: card.name, amountCents: card.invoiceCents, dueOn: card.dueOn })}>Pagar fatura</button> : null}<RecordActions label={card.name} onEdit={() => onEdit('cards', card)} onDelete={() => onRequestDelete('cards', card)} /></div></li>)}</ul><ReconciliationPanel targetType="card" targets={cards} calculatedBalances={invoiceBalances} reconciliations={reconciliations} onReconciled={onReconciled} /></> : <Empty title="Nenhum cartão por enquanto">Adicione um cartão se quiser acompanhar as compras no crédito.</Empty>;
}

function CategoryList({ categories, onEdit, onRequestDelete }) {
  if (!categories.length) return <Empty title="Nenhuma categoria por enquanto">Crie categorias simples para reconhecer onde seu dinheiro é usado.</Empty>;
  return <ul className="resource-list">{categories.map((category) => <li key={category.id}><div className="record-main"><strong>{category.name}</strong><span>{category.type === 'income' ? 'Entrada' : 'Saída'}</span></div><div className="record-side"><b className={category.type === 'income' ? 'positive' : 'negative'}>{category.type === 'income' ? 'Entrada' : 'Saída'}</b><RecordActions label={category.name} onEdit={() => onEdit('categories', category)} onDelete={() => onRequestDelete('categories', category)} /></div></li>)}</ul>;
}

function RecurringList({ recurring, onEdit, onRequestDelete }) {
  return recurring.length ? <ul className="resource-list">{recurring.map((item) => <li key={item.id}><div className="record-main"><strong>{item.description}</strong><span>Todo dia {item.dayOfMonth} · próximo: {item.nextOccurrenceOn || item.startsOn}</span></div><div className="record-side"><b className={item.direction === 'income' ? 'positive' : 'negative'}>{item.direction === 'income' ? '+' : '−'}{money(item.amountCents)}</b><RecordActions label={item.description} onEdit={() => onEdit('recurring', item)} onDelete={() => onRequestDelete('recurring', item)} /></div></li>)}</ul> : <Empty title="Nenhum lançamento recorrente">Programe despesas e entradas que se repetem todo mês.</Empty>;
}

function ProgressMeter({ current, target, tone = 'calm', label = 'Progresso' }) {
  const percentage = target > 0 ? Math.min(100, Math.round((current / target) * 100)) : 0;
  return <div className={`progress-meter ${tone}`} role="progressbar" aria-label={label} aria-valuemin="0" aria-valuemax={target} aria-valuenow={Math.min(current, target)}><span style={{ width: `${percentage}%` }} /></div>;
}

function BudgetList({ budgets, categories, transactions, onEdit, onRequestDelete }) {
  const categoryNames = new Map(categories.map((item) => [item.id, item.name]));
  const snapshots = useMemo(() => budgetSnapshots(budgets, transactions), [budgets, transactions]);
  return budgets.length ? <ul className="resource-list budget-list">{snapshots.map((item) => <li key={item.id} className={`budget-row ${item.tone}`}><div className="record-main"><strong>{item.name}</strong><span>{categoryNames.get(item.categoryId) || 'Categoria removida'} · {item.month}</span><span className="budget-spending">Gasto {money(item.spentCents)} de {money(item.limitCents)} · {budgetMessage(item)}</span><ProgressMeter current={item.spentCents} target={item.limitCents} tone={item.tone} label={`Orçamento ${item.name}: ${item.percentage}% utilizado`} /></div><div className="record-side"><b className={item.tone === 'danger' ? 'negative' : ''}>{item.percentage}%</b><RecordActions label={item.name} onEdit={() => onEdit('budgets', item)} onDelete={() => onRequestDelete('budgets', item)} /></div></li>)}</ul> : <Empty title="Nenhum orçamento por enquanto">Crie um limite mensal para uma categoria que você quer observar mais de perto.</Empty>;
}

function GoalList({ goals, onEdit, onRequestDelete }) {
  return goals.length ? <ul className="resource-list">{goals.map((item) => <li key={item.id}><div className="record-main"><strong>{item.name}</strong><span>{money(item.savedCents)} de {money(item.targetCents)}{item.targetDate ? ` · até ${dateFormatter.format(new Date(`${item.targetDate}T12:00:00`))}` : ''}</span><ProgressMeter current={item.savedCents} target={item.targetCents} /></div><div className="record-side"><b>{item.targetCents ? `${Math.min(100, Math.round((item.savedCents / item.targetCents) * 100))}%` : '0%'}</b><RecordActions label={item.name} onEdit={() => onEdit('goals', item)} onDelete={() => onRequestDelete('goals', item)} /></div></li>)}</ul> : <Empty title="Nenhuma meta por enquanto">Crie uma meta para transformar o que você quer em um caminho visível.</Empty>;
}

function DebtList({ debts, onEdit, onRequestDelete, onPay }) {
  return debts.length ? <ul className="resource-list">{debts.map((item) => <li key={item.id}><div className="record-main"><strong>{item.name}</strong><span>Vence dia {item.dueDay} · juros de {(item.interestRateBps / 100).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}% ao mês</span></div><div className="record-side"><b className="negative">{money(item.balanceCents)}</b>{item.balanceCents > 0 ? <button type="button" className="mini-button" onClick={() => onPay({ type: 'debt', id: item.id, name: item.name, amountCents: item.balanceCents })}>Pagar dívida</button> : null}<RecordActions label={item.name} onEdit={() => onEdit('debts', item)} onDelete={() => onRequestDelete('debts', item)} /></div></li>)}</ul> : <Empty title="Nenhuma dívida registrada">Inclua apenas o que você quer acompanhar para ter uma visão mais realista.</Empty>;
}

function SavingsList({ savings, onEdit, onRequestDelete }) {
  return savings.length ? <ul className="resource-list">{savings.map((item) => <li key={item.id}><div className="record-main"><strong>{item.name}</strong><span>{money(item.balanceCents)} reservado{item.targetCents ? ` de ${money(item.targetCents)}` : ''}</span><ProgressMeter current={item.balanceCents} target={item.targetCents} /></div><div className="record-side"><b className="positive">{item.targetCents ? `${Math.min(100, Math.round((item.balanceCents / item.targetCents) * 100))}%` : money(item.balanceCents)}</b><RecordActions label={item.name} onEdit={() => onEdit('savings', item)} onDelete={() => onRequestDelete('savings', item)} /></div></li>)}</ul> : <Empty title="Nenhuma reserva por enquanto">Separe uma reserva, mesmo que ela ainda esteja começando.</Empty>;
}

function SubscriptionPage() {
  return <Empty title="Assinatura em evolução">Esta área continua conectada ao restante do shell, mas a próxima etapa aqui será o gerenciamento visual do plano.</Empty>;
}

export function Dashboard({ user }) {
  const [page, setPage] = useState(() => new URLSearchParams(window.location.search).get('page') || 'overview');
  const [notice, setNotice] = useState('');
  const [editing, setEditing] = useState(null);
  const [paymentTarget, setPaymentTarget] = useState(null);
  const [pendingDelete, setPendingDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const state = useFinanceData();
  const transactionFilters = useTransactionFilters();

  useEffect(() => {
    const sync = () => setPage(new URLSearchParams(window.location.search).get('page') || 'overview');
    window.addEventListener('popstate', sync);
    return () => window.removeEventListener('popstate', sync);
  }, []);

  useEffect(() => {
    setEditing(null);
    setPaymentTarget(null);
    setPendingDelete(null);
    setNotice('');
  }, [page]);

  async function done(message) {
    await state.reload();
    setEditing(null);
    setPaymentTarget(null);
    setPendingDelete(null);
    setNotice(message);
  }

  function handleEdit(resource, item) {
    setPendingDelete(null);
    setPaymentTarget(null);
    setEditing({ resource, item });
    setNotice('');
  }

  function handleRequestDelete(resource, item) {
    setEditing((current) => current?.item?.id === item.id ? null : current);
    setPaymentTarget(null);
    setPendingDelete({ resource, id: item.id, revision: item.revision, name: item.name || item.description || 'este item' });
    setNotice('');
  }

  function handlePayment(target) {
    setEditing(null);
    setPendingDelete(null);
    setPaymentTarget(target);
    setNotice('');
  }

  async function confirmDelete() {
    if (!pendingDelete) return;
    setDeleting(true);
    try {
      await financeApi.delete(pendingDelete.resource, pendingDelete.id, pendingDelete.revision);
      await done('Registro removido com confirmação.');
    } catch (error) {
      setNotice(error.message || 'Não foi possível excluir o registro.');
    } finally {
      setDeleting(false);
    }
  }

  const contentProps = {
    accounts: state.accounts,
    cards: state.cards,
    categories: state.categories,
    budgets: state.budgets,
    goals: state.goals,
    debts: state.debts,
    savings: state.savings,
    recurring: state.recurring,
    reconciliations: state.reconciliations,
    transactions: state.transactions,
    onEdit: handleEdit,
    onRequestDelete: handleRequestDelete,
    onReconciled: state.addReconciliation,
    onResolved: state.resolveReconciliation,
    onImported: state.addTransactions
  };

  const forms = {
    transactions: <TransactionForm key={editing?.item?.id || 'new'} accounts={state.accounts} cards={state.cards} categories={state.categories} initialData={editing?.resource === 'transactions' ? editing.item : null} onDone={done} onCancel={() => setEditing(null)} />,
    accounts: <AccountForm key={editing?.item?.id || 'new'} initialData={editing?.resource === 'accounts' ? editing.item : null} onDone={done} onCancel={() => setEditing(null)} />,
    cards: paymentTarget?.type === 'cardInvoice' ? <PaymentForm key={`payment_${paymentTarget.id}`} accounts={state.accounts} target={paymentTarget} onDone={done} onCancel={() => setPaymentTarget(null)} /> : <CardForm key={editing?.item?.id || 'new'} initialData={editing?.resource === 'cards' ? editing.item : null} onDone={done} onCancel={() => setEditing(null)} />,
    budgets: <BudgetForm key={editing?.item?.id || 'new'} categories={state.categories} initialData={editing?.resource === 'budgets' ? editing.item : null} onDone={done} onCancel={() => setEditing(null)} />,
    goals: <GoalForm key={editing?.item?.id || 'new'} initialData={editing?.resource === 'goals' ? editing.item : null} onDone={done} onCancel={() => setEditing(null)} />,
    debts: paymentTarget?.type === 'debt' ? <PaymentForm key={`payment_${paymentTarget.id}`} accounts={state.accounts} target={paymentTarget} onDone={done} onCancel={() => setPaymentTarget(null)} /> : <DebtForm key={editing?.item?.id || 'new'} initialData={editing?.resource === 'debts' ? editing.item : null} onDone={done} onCancel={() => setEditing(null)} />,
    savings: <SavingsForm key={editing?.item?.id || 'new'} initialData={editing?.resource === 'savings' ? editing.item : null} onDone={done} onCancel={() => setEditing(null)} />,
    recurring: <RecurringForm key={editing?.item?.id || 'new'} accounts={state.accounts} categories={state.categories} initialData={editing?.resource === 'recurring' ? editing.item : null} onDone={done} onCancel={() => setEditing(null)} />,
    categories: <CategoryForm key={editing?.item?.id || 'new'} initialData={editing?.resource === 'categories' ? editing.item : null} onDone={done} onCancel={() => setEditing(null)} />
  };

  const lists = {
    transactions: <TransactionList {...contentProps} filters={transactionFilters.filters} onFilterChange={transactionFilters.updateFilter} onClearFilters={transactionFilters.clearFilters} />,
    accounts: <AccountList {...contentProps} />,
    cards: <CardList {...contentProps} onPay={handlePayment} />,
    budgets: <BudgetList {...contentProps} />,
    goals: <GoalList {...contentProps} />,
    debts: <DebtList {...contentProps} onPay={handlePayment} />,
    savings: <SavingsList {...contentProps} />,
    recurring: <RecurringList {...contentProps} />,
    categories: <CategoryList {...contentProps} />
  };

  const title = pageTitle[page];

  return (
    <>
      <a className="skip-link" href="#main-content">Pular para o conteúdo</a>
      <main className="workspace" id="main-content">
        <header className="app-header">
          <Brand />
          <div>
            <span className="account-name">{user.displayName || user.email}</span>
            <button className="text-button" onClick={logout}>Sair</button>
          </div>
        </header>
        <Nav page={page} />
        <Feedback error={Boolean(state.error)}>{state.error || notice}</Feedback>
        {state.loading ? <p className="loading-copy" role="status">Atualizando seus dados…</p> : page === 'overview' ? <>{pendingDelete ? <ConfirmDeleteCard item={pendingDelete} busy={deleting} onCancel={() => setPendingDelete(null)} onConfirm={confirmDelete} /> : null}<Overview transactions={state.transactions} accounts={state.accounts} cards={state.cards} categories={state.categories} budgets={state.budgets} debts={state.debts} recurring={state.recurring} insightEvents={state.insightEvents} insightPreferences={state.insightPreferences} onRecordInsightEvent={state.addInsightEvent} onSaveInsightPreferences={state.saveInsightPreferences} onEdit={handleEdit} onRequestDelete={handleRequestDelete} /></> : page === 'reports' ? <><Reports accounts={state.accounts} budgets={state.budgets} cards={state.cards} debts={state.debts} recurring={state.recurring} transactions={state.transactions} categories={state.categories} goals={state.goals} insightEvents={state.insightEvents} insightPreferences={state.insightPreferences} onRefresh={state.reload} /><CashFlowForecast accounts={state.accounts} cards={state.cards} categories={state.categories} debts={state.debts} recurring={state.recurring} scenarios={state.scenarios} transactions={state.transactions} onRefresh={state.reload} onScenarioSaved={state.addScenario} /></> : page === 'subscription' ? <SubscriptionPage /> : <section className="workspace-page"><div className="page-heading"><div><p className="eyebrow">Organização</p><h1>{title}</h1></div><p>{pageDescription[page]}</p></div><div className="work-grid"><div>{lists[page]}</div><div>{pendingDelete?.resource === page ? <ConfirmDeleteCard item={pendingDelete} busy={deleting} onCancel={() => setPendingDelete(null)} onConfirm={confirmDelete} /> : null}{forms[page]}</div></div></section>}
      </main>
    </>
  );
}
