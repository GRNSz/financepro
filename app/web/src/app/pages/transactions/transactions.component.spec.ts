import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TransactionsComponent } from './transactions.component';
import { ApiError, ApiService } from '../../core/api.service';
import { AppStore } from '../../core/store';

const CATS = [
  { id: 'exp-alimentacao', name: 'Alimentação', type: 'expense', color: '#E4572E' },
  { id: 'inc-salario', name: 'Salário', type: 'income', color: '#2E9E5B' },
];
const TX = [
  { id: 't1', type: 'expense', amountCents: 12000, date: '2026-12-10', accountId: 'c', categoryId: 'exp-alimentacao', note: 'Mercado', createdAt: 2 },
  { id: 't2', type: 'income', amountCents: 500000, date: '2026-12-10', accountId: 'c', categoryId: 'inc-salario', createdAt: 1 },
  { id: 't3', type: 'expense', amountCents: 3000, date: '2026-12-02', accountId: 'c', categoryId: 'exp-alimentacao', createdAt: 3 },
];

function setup(api: Record<string, unknown>, plan: 'free' | 'premium' = 'free') {
  TestBed.configureTestingModule({ imports: [TransactionsComponent], providers: [provideRouter([]), { provide: ApiService, useValue: api }] });
  const store = TestBed.inject(AppStore);
  store.categories.set(CATS as any);
  store.accounts.set([{ id: 'c', name: 'Carteira', initialBalanceCents: 0, archived: false }]);
  store.me.set({ uid: 'u', displayName: 'A', currency: 'BRL', plan, limits: { maxActiveAccounts: 2, historyMonths: 12, csv: plan === 'premium' } });
  store.loaded.set(true);
  const fixture = TestBed.createComponent(TransactionsComponent);
  fixture.detectChanges();
  return { fixture, store, el: fixture.nativeElement as HTMLElement };
}
const settle = async (f: { whenStable(): Promise<unknown>; detectChanges(): void }) => { await f.whenStable(); f.detectChanges(); await f.whenStable(); f.detectChanges(); };

describe('TransactionsComponent', () => {
  it('groups by day with signed amounts', async () => {
    const { fixture, el } = setup({ listTransactions: vi.fn(async () => TX) });
    await settle(fixture);
    expect(el.querySelectorAll('[data-test="day"]').length).toBe(2);
    expect(el.textContent).toContain('− R$ 120,00');
    expect(el.textContent).toContain('+ R$ 5.000,00');
    expect(el.textContent).toContain('Mercado');
  });

  it('filters by category through the API', async () => {
    const list = vi.fn(async () => TX);
    const { fixture, el } = setup({ listTransactions: list });
    await settle(fixture);
    const sel = el.querySelector<HTMLSelectElement>('#filter-category')!;
    sel.value = 'inc-salario';
    sel.dispatchEvent(new Event('change'));
    await settle(fixture);
    expect(list).toHaveBeenLastCalledWith(expect.any(String), expect.objectContaining({ categoryId: 'inc-salario' }));
  });

  it('asks for confirmation before deleting, then deletes and reloads', async () => {
    const del = vi.fn(async () => undefined);
    const list = vi.fn(async () => TX);
    const { fixture, el, store } = setup({ listTransactions: list, deleteTransaction: del });
    await settle(fixture);
    el.querySelector<HTMLButtonElement>('[data-tx="t1"] [data-test="open"]')!.click();
    fixture.detectChanges();
    el.querySelector<HTMLButtonElement>('[data-test="delete"]')!.click();
    fixture.detectChanges();
    expect(del).not.toHaveBeenCalled();
    expect(el.textContent).toContain('Excluir este lançamento?');
    el.querySelector<HTMLButtonElement>('[data-test="confirm-delete"]')!.click();
    await settle(fixture);
    expect(del).toHaveBeenCalledWith('t1');
    expect(store.toast()).toBe('Lançamento excluído');
  });

  it('opens the sheet in edit mode', async () => {
    const { fixture, el, store } = setup({ listTransactions: vi.fn(async () => TX) });
    await settle(fixture);
    el.querySelector<HTMLButtonElement>('[data-tx="t1"] [data-test="open"]')!.click();
    fixture.detectChanges();
    el.querySelector<HTMLButtonElement>('[data-test="edit"]')!.click();
    expect(store.editing()?.id).toBe('t1');
    expect(store.sheetOpen()).toBe(true);
  });

  it('shows a short, dismissible message at the history limit', async () => {
    const err = new ApiError(403, 'LIMIT_HISTORY', 'O plano grátis mostra os últimos 12 meses.');
    const { fixture, el } = setup({ listTransactions: vi.fn(async () => { throw err; }) });
    await settle(fixture);
    expect(el.textContent).toContain('O plano grátis mostra os últimos 12 meses.');
    expect(el.querySelector('[aria-label="Mês seguinte"]')).not.toBeNull();
  });

  it('CSV export is disabled on the free plan and works on premium', async () => {
    const free = setup({ listTransactions: vi.fn(async () => TX) });
    await settle(free.fixture);
    expect(free.el.querySelector<HTMLButtonElement>('[data-test="csv"]')!.disabled).toBe(true);
    TestBed.resetTestingModule();
    const csv = vi.fn(async () => 'date,type\n');
    const prem = setup({ listTransactions: vi.fn(async () => TX), exportCsv: csv }, 'premium');
    await settle(prem.fixture);
    const btn = prem.el.querySelector<HTMLButtonElement>('[data-test="csv"]')!;
    expect(btn.disabled).toBe(false);
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    btn.click();
    await settle(prem.fixture);
    expect(csv).toHaveBeenCalled();
  });
});
