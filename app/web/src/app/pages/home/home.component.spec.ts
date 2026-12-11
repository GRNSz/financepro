import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { HomeComponent } from './home.component';
import { ApiError, ApiService } from '../../core/api.service';
import { AppStore } from '../../core/store';

const SUMMARY = {
  month: '2026-12', incomeCents: 520000, expenseCents: 50000, balanceCents: 470000, accountsBalanceCents: 480000,
  byCategory: [
    { categoryId: 'exp-moradia', name: 'Moradia', color: '#3D5A80', totalCents: 30000 },
    { categoryId: 'exp-alimentacao', name: 'Alimentação', color: '#E4572E', totalCents: 20000 },
  ],
};
const TX = [{ id: 't1', type: 'expense', amountCents: 12000, date: '2026-12-10', accountId: 'c', categoryId: 'exp-alimentacao', note: 'Mercado', createdAt: 1 }];

function setup(api: Partial<Record<keyof ApiService, unknown>>) {
  TestBed.configureTestingModule({ imports: [HomeComponent], providers: [provideRouter([]), { provide: ApiService, useValue: api }] });
  const store = TestBed.inject(AppStore);
  store.categories.set([{ id: 'exp-alimentacao', name: 'Alimentação', type: 'expense', color: '#E4572E' }] as any);
  store.loaded.set(true);
  const fixture = TestBed.createComponent(HomeComponent);
  fixture.detectChanges();
  return { fixture, store, el: fixture.nativeElement as HTMLElement, api };
}
const settle = async (f: { whenStable(): Promise<unknown>; detectChanges(): void }) => { await f.whenStable(); f.detectChanges(); await f.whenStable(); f.detectChanges(); };

describe('HomeComponent', () => {
  it('shows balance, income, expenses and spending by category', async () => {
    const { fixture, el } = setup({ summary: vi.fn(async () => SUMMARY), listTransactions: vi.fn(async () => TX) });
    await settle(fixture);
    expect(el.textContent).toContain('R$ 4.700,00');
    expect(el.textContent).toContain('+ R$ 5.200,00');
    expect(el.textContent).toContain('− R$ 500,00');
    expect(el.textContent).toContain('Moradia');
    expect(el.textContent).toContain('R$ 300,00');
    expect(el.querySelector('[role="img"]')?.getAttribute('aria-label')).toContain('Moradia');
    expect(el.textContent).toContain('Mercado');
  });

  it('shows an empty state inviting the first entry', async () => {
    const { fixture, el } = setup({
      summary: vi.fn(async () => ({ ...SUMMARY, incomeCents: 0, expenseCents: 0, balanceCents: 0, byCategory: [] })),
      listTransactions: vi.fn(async () => []),
    });
    await settle(fixture);
    expect(el.textContent).toContain('Nenhum lançamento neste mês');
    expect(el.textContent).toContain('Toque em +');
  });

  it('reloads when a transaction is saved (txVersion bump) and when the month changes', async () => {
    const summary = vi.fn(async () => SUMMARY);
    const { fixture, store, el } = setup({ summary, listTransactions: vi.fn(async () => TX) });
    await settle(fixture);
    const calls = summary.mock.calls.length;
    store.bump();
    await settle(fixture);
    expect(summary.mock.calls.length).toBe(calls + 1);
    el.querySelector<HTMLButtonElement>('[aria-label="Mês anterior"]')!.click();
    await settle(fixture);
    expect(summary.mock.calls.length).toBe(calls + 2);
  });

  it('shows a short, non-blocking message when the plan history limit is hit', async () => {
    const err = new ApiError(403, 'LIMIT_HISTORY', 'O plano grátis mostra os últimos 12 meses.');
    const { fixture, el } = setup({ summary: vi.fn(async () => { throw err; }), listTransactions: vi.fn(async () => { throw err; }) });
    await settle(fixture);
    expect(el.textContent).toContain('O plano grátis mostra os últimos 12 meses.');
    expect(el.querySelector('[aria-label="Mês seguinte"]')).not.toBeNull(); // navegação continua disponível
  });
});
