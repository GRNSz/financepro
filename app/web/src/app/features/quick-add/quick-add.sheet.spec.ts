import { TestBed } from '@angular/core/testing';
import { QuickAddSheet } from './quick-add.sheet';
import { ApiService } from '../../core/api.service';
import { AppStore } from '../../core/store';

const CATS = [
  { id: 'exp-alimentacao', name: 'Alimentação', type: 'expense', color: '#E4572E' },
  { id: 'exp-lazer', name: 'Lazer', type: 'expense', color: '#8E6BBF' },
  { id: 'inc-salario', name: 'Salário', type: 'income', color: '#2E9E5B' },
];

function setup(accounts = [{ id: 'carteira', name: 'Carteira', initialBalanceCents: 0, archived: false }]) {
  localStorage.clear();
  const api = { createTransaction: vi.fn(async (dto: any) => ({ id: 't1', createdAt: 1, ...dto })) };
  TestBed.configureTestingModule({ imports: [QuickAddSheet], providers: [{ provide: ApiService, useValue: api }] });
  const store = TestBed.inject(AppStore);
  store.accounts.set(accounts as any);
  store.categories.set(CATS as any);
  store.sheetOpen.set(true);
  const fixture = TestBed.createComponent(QuickAddSheet);
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  const type = (value: string) => {
    const i = el.querySelector<HTMLInputElement>('#amount')!;
    i.value = value;
    i.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  };
  const save = async () => {
    el.querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
    fixture.detectChanges();
  };
  return { fixture, el, api, store, type, save };
}

describe('QuickAddSheet', () => {
  it('opens as a labelled modal dialog with expense preselected and today as the date', () => {
    const { el } = setup();
    const dialog = el.querySelector('[role="dialog"]')!;
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(el.querySelector<HTMLInputElement>('[data-test="type-expense"]')!.getAttribute('aria-pressed')).toBe('true');
    expect(el.querySelector<HTMLInputElement>('#date')!.value).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(el.textContent).toContain('Alimentação');
    expect(el.textContent).not.toContain('Salário');
  });

  it('shows an error and does not call the API for an empty or zero amount', async () => {
    const { el, api, save, type } = setup();
    await save();
    expect(el.querySelector('[role="alert"]')?.textContent).toContain('Informe um valor maior que zero.');
    type('0');
    await save();
    expect(api.createTransaction).not.toHaveBeenCalled();
  });

  it('saves in 3 steps (amount → category → save), then closes and refreshes', async () => {
    const { el, fixture, api, store, type, save } = setup();
    const before = store.txVersion();
    type('12,50');
    el.querySelector<HTMLButtonElement>('[data-category="exp-lazer"]')!.click();
    fixture.detectChanges();
    await save();
    expect(api.createTransaction).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'expense', amountCents: 1250, categoryId: 'exp-lazer', accountId: 'carteira' }),
    );
    expect(store.sheetOpen()).toBe(false);
    expect(store.txVersion()).toBe(before + 1);
    expect(store.toast()).toBe('Lançamento salvo');
  });

  it('switching to income shows income categories only', () => {
    const { el, fixture } = setup();
    el.querySelector<HTMLButtonElement>('[data-test="type-income"]')!.click();
    fixture.detectChanges();
    expect(el.textContent).toContain('Salário');
    expect(el.textContent).not.toContain('Alimentação');
  });

  it('remembers the last category used', async () => {
    const first = setup();
    first.type('5');
    first.el.querySelector<HTMLButtonElement>('[data-category="exp-lazer"]')!.click();
    first.fixture.detectChanges();
    await first.save();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ imports: [QuickAddSheet], providers: [{ provide: ApiService, useValue: first.api }] });
    const store = TestBed.inject(AppStore);
    store.accounts.set([{ id: 'carteira', name: 'Carteira', initialBalanceCents: 0, archived: false }]);
    store.categories.set(CATS as any);
    store.sheetOpen.set(true);
    const f = TestBed.createComponent(QuickAddSheet);
    f.detectChanges();
    expect(f.nativeElement.querySelector('[data-category="exp-lazer"]').getAttribute('aria-pressed')).toBe('true');
  });

  it('only asks for the account when there is more than one', () => {
    expect(setup().el.querySelector('#account')).toBeNull();
    TestBed.resetTestingModule();
    const two = setup([
      { id: 'a', name: 'A', initialBalanceCents: 0, archived: false },
      { id: 'b', name: 'B', initialBalanceCents: 0, archived: false },
    ]);
    expect(two.el.querySelector('#account')).not.toBeNull();
  });

  it('shows the API error message when saving fails', async () => {
    const { el, api, type, save, store } = setup();
    api.createTransaction.mockRejectedValueOnce(new Error('Falhou'));
    type('10');
    await save();
    expect(el.querySelector('[role="alert"]')).not.toBeNull();
    expect(store.sheetOpen()).toBe(true);
  });

  it('edit mode prefills the form and saves with updateTransaction', async () => {
    const { el, fixture, api, store, save } = setup();
    (api as any).updateTransaction = vi.fn(async () => ({}));
    store.sheetOpen.set(false);
    fixture.detectChanges();
    store.openEdit({ id: 't9', type: 'expense', amountCents: 1250, date: '2026-12-01', accountId: 'carteira', categoryId: 'exp-lazer', note: 'Cinema', createdAt: 1 });
    fixture.detectChanges();
    expect(el.querySelector<HTMLInputElement>('#amount')!.value).toBe('12,50');
    expect(el.querySelector<HTMLInputElement>('#note')!.value).toBe('Cinema');
    expect(el.textContent).toContain('Editar lançamento');
    await save();
    expect((api as any).updateTransaction).toHaveBeenCalledWith('t9', expect.objectContaining({ amountCents: 1250, categoryId: 'exp-lazer', date: '2026-12-01' }));
    expect(api.createTransaction).not.toHaveBeenCalled();
    expect(store.editing()).toBeNull();
  });

  it('closes with the Escape key', () => {
    const { el, fixture, store } = setup();
    el.querySelector('[role="dialog"]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();
    expect(store.sheetOpen()).toBe(false);
  });
});
