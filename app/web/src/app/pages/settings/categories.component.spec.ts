import { TestBed } from '@angular/core/testing';
import { CategoriesComponent } from './categories.component';
import { ApiError, ApiService } from '../../core/api.service';
import { AppStore } from '../../core/store';

function setup(api: Record<string, unknown>) {
  TestBed.configureTestingModule({ imports: [CategoriesComponent], providers: [{ provide: ApiService, useValue: api }] });
  const store = TestBed.inject(AppStore);
  store.categories.set([
    { id: 'exp-lazer', name: 'Lazer', type: 'expense', color: '#8E6BBF' },
    { id: 'inc-salario', name: 'Salário', type: 'income', color: '#2E9E5B' },
  ]);
  const fixture = TestBed.createComponent(CategoriesComponent);
  fixture.detectChanges();
  return { fixture, el: fixture.nativeElement as HTMLElement };
}
const settle = async (f: { whenStable(): Promise<unknown>; detectChanges(): void }) => { await f.whenStable(); f.detectChanges(); };

describe('CategoriesComponent', () => {
  it('creates a category of the selected type', async () => {
    const create = vi.fn(async () => ({}));
    const { fixture, el } = setup({ createCategory: create, listCategories: vi.fn(async () => []) });
    const input = el.querySelector<HTMLInputElement>('#category-name')!;
    input.value = 'Pets';
    input.dispatchEvent(new Event('input'));
    el.querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit'));
    await settle(fixture);
    expect(create).toHaveBeenCalledWith({ name: 'Pets', type: 'expense', color: expect.stringMatching(/^#[0-9A-Fa-f]{6}$/) });
  });

  it('explains clearly when a category is in use (409)', async () => {
    const del = vi.fn(async () => { throw new ApiError(409, 'CATEGORY_IN_USE', 'x'); });
    const { fixture, el } = setup({ deleteCategory: del });
    el.querySelector<HTMLButtonElement>('[data-category-delete="exp-lazer"]')!.click();
    fixture.detectChanges();
    el.querySelector<HTMLButtonElement>('[data-test="confirm-delete"]')!.click();
    await settle(fixture);
    expect(el.querySelector('[role="alert"]')?.textContent).toContain('tem lançamentos e não pode ser excluída');
  });

  it('renames a category', async () => {
    const updateCategory = vi.fn(async () => ({}));
    const { fixture, el } = setup({ updateCategory, listCategories: vi.fn(async () => []) });
    el.querySelector<HTMLButtonElement>('[data-category-edit="exp-lazer"]')!.click();
    fixture.detectChanges();
    const name = el.querySelector<HTMLInputElement>('[data-test="edit-name"]')!;
    name.value = 'Diversão';
    name.dispatchEvent(new Event('input'));
    el.querySelector<HTMLFormElement>('form.edit')!.dispatchEvent(new Event('submit'));
    await settle(fixture);
    expect(updateCategory).toHaveBeenCalledWith('exp-lazer', { name: 'Diversão' });
  });
});
