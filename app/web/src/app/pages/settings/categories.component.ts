import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { ApiError, ApiService, TxType } from '../../core/api.service';
import { AppStore } from '../../core/store';

export const PALETTE = ['#E4572E', '#F2A541', '#2A9D8F', '#3D5A80', '#8E6BBF', '#D6457A', '#2E9E5B', '#7A8794'];

@Component({
  selector: 'app-categories',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './categories.component.html',
  styleUrl: './settings.shared.scss',
})
export class CategoriesComponent {
  private readonly api = inject(ApiService);
  protected readonly store = inject(AppStore);

  readonly palette = PALETTE;
  readonly name = signal('');
  readonly type = signal<TxType>('expense');
  readonly color = signal(PALETTE[0]);
  readonly error = signal<string | null>(null);
  readonly confirmId = signal<string | null>(null);
  readonly busy = signal(false);
  readonly editId = signal<string | null>(null);
  readonly editName = signal('');
  readonly expenses = computed(() => this.store.categories().filter((c) => c.type === 'expense'));
  readonly incomes = computed(() => this.store.categories().filter((c) => c.type === 'income'));

  async add() {
    const name = this.name().trim();
    if (!name || this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.api.createCategory({ name, type: this.type(), color: this.color() });
      this.name.set('');
      await this.store.refreshCategories();
    } catch (e) {
      this.error.set((e as Error).message || 'Não foi possível criar a categoria.');
    } finally {
      this.busy.set(false);
    }
  }

  startEdit(c: { id: string; name: string }) {
    this.editId.set(c.id);
    this.editName.set(c.name);
    this.error.set(null);
  }

  async saveEdit() {
    const id = this.editId();
    const name = this.editName().trim();
    if (!id || !name || this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.api.updateCategory(id, { name });
      this.editId.set(null);
      await this.store.refreshCategories();
    } catch (e) {
      this.error.set((e as Error).message || 'Não foi possível renomear a categoria.');
    } finally {
      this.busy.set(false);
    }
  }

  async remove(id: string) {
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.api.deleteCategory(id);
      this.confirmId.set(null);
      await this.store.refreshCategories();
    } catch (e) {
      this.confirmId.set(null);
      this.error.set(
        e instanceof ApiError && e.code === 'CATEGORY_IN_USE'
          ? 'Esta categoria tem lançamentos e não pode ser excluída.'
          : (e as Error).message || 'Não foi possível excluir a categoria.',
      );
    } finally {
      this.busy.set(false);
    }
  }
}
