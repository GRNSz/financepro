import { TestBed } from '@angular/core/testing';
import { AccountsComponent } from './accounts.component';
import { ApiError, ApiService } from '../../core/api.service';
import { AppStore } from '../../core/store';

function setup(api: Record<string, unknown>) {
  TestBed.configureTestingModule({ imports: [AccountsComponent], providers: [{ provide: ApiService, useValue: api }] });
  const store = TestBed.inject(AppStore);
  store.accounts.set([{ id: 'a1', name: 'Carteira', initialBalanceCents: 0, archived: false }]);
  const fixture = TestBed.createComponent(AccountsComponent);
  fixture.detectChanges();
  return { fixture, el: fixture.nativeElement as HTMLElement, store };
}
const settle = async (f: { whenStable(): Promise<unknown>; detectChanges(): void }) => { await f.whenStable(); f.detectChanges(); };

describe('AccountsComponent', () => {
  it('lists accounts and adds a new one', async () => {
    const create = vi.fn(async () => ({ id: 'a2', name: 'Nubank', initialBalanceCents: 0, archived: false }));
    const listAccounts = vi.fn(async () => [{ id: 'a1', name: 'Carteira' }, { id: 'a2', name: 'Nubank' }]);
    const { fixture, el } = setup({ createAccount: create, listAccounts });
    expect(el.textContent).toContain('Carteira');
    const input = el.querySelector<HTMLInputElement>('#account-name')!;
    input.value = 'Nubank';
    input.dispatchEvent(new Event('input'));
    el.querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit'));
    await settle(fixture);
    expect(create).toHaveBeenCalledWith({ name: 'Nubank', initialBalanceCents: 0 });
  });

  it('explains the free-plan account limit in plain language', async () => {
    const create = vi.fn(async () => { throw new ApiError(403, 'LIMIT_ACCOUNTS', 'x'); });
    const { fixture, el } = setup({ createAccount: create });
    const input = el.querySelector<HTMLInputElement>('#account-name')!;
    input.value = 'Outra';
    input.dispatchEvent(new Event('input'));
    el.querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit'));
    await settle(fixture);
    expect(el.querySelector('[role="alert"]')?.textContent).toContain('limite de contas do plano grátis');
  });

  it('lists archived accounts and restores one', async () => {
    const updateAccount = vi.fn(async () => ({}));
    const listAccounts = vi.fn(async (includeArchived?: boolean) => includeArchived ? [{ id: 'a1', name: 'Carteira', archived: false }, { id: 'old', name: 'Velha', initialBalanceCents: 0, archived: true }] : [{ id: 'a1', name: 'Carteira', archived: false }]);
    const { fixture, el } = setup({ updateAccount, listAccounts });
    await settle(fixture);
    expect(el.querySelector('[data-test="archived-list"]')?.textContent).toContain('Velha');
    el.querySelector<HTMLButtonElement>('[data-restore="old"]')!.click();
    await settle(fixture);
    expect(updateAccount).toHaveBeenCalledWith('old', { archived: false });
  });

  it('explains the plan limit when restoring is not possible', async () => {
    const updateAccount = vi.fn(async () => { throw new ApiError(403, 'LIMIT_ACCOUNTS', 'x'); });
    const listAccounts = vi.fn(async (includeArchived?: boolean) => includeArchived ? [{ id: 'old', name: 'Velha', initialBalanceCents: 0, archived: true }] : []);
    const { fixture, el } = setup({ updateAccount, listAccounts });
    await settle(fixture);
    el.querySelector<HTMLButtonElement>('[data-restore="old"]')!.click();
    await settle(fixture);
    expect(el.querySelector('[role="alert"]')?.textContent).toContain('limite de contas do plano grátis');
  });

  it('archives an account after confirmation', async () => {
    const archive = vi.fn(async () => undefined);
    const { fixture, el } = setup({ archiveAccount: archive, listAccounts: vi.fn(async () => []) });
    el.querySelector<HTMLButtonElement>('[data-test="archive"]')!.click();
    fixture.detectChanges();
    expect(archive).not.toHaveBeenCalled();
    el.querySelector<HTMLButtonElement>('[data-test="confirm-archive"]')!.click();
    await settle(fixture);
    expect(archive).toHaveBeenCalledWith('a1');
  });

  it('renames an account and sets its initial balance', async () => {
    const updateAccount = vi.fn(async () => ({}));
    const { fixture, el } = setup({ updateAccount, listAccounts: vi.fn(async () => []) });
    el.querySelector<HTMLButtonElement>('[data-test="edit"]')!.click();
    fixture.detectChanges();
    const name = el.querySelector<HTMLInputElement>('[data-test="edit-name"]')!;
    name.value = 'Carteira nova';
    name.dispatchEvent(new Event('input'));
    const bal = el.querySelector<HTMLInputElement>('[data-test="edit-balance"]')!;
    bal.value = '-1.234,50';
    bal.dispatchEvent(new Event('input'));
    el.querySelector<HTMLFormElement>('form.edit')!.dispatchEvent(new Event('submit'));
    await settle(fixture);
    expect(updateAccount).toHaveBeenCalledWith('a1', { name: 'Carteira nova', initialBalanceCents: -123450 });
  });
});
