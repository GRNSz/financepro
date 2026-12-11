import { Injectable, inject, signal } from '@angular/core';
import { Account, ApiService, Category, Me, Transaction } from './api.service';

/** Estado compartilhado: perfil, contas, categorias, folha de lançamento e aviso (toast). */
@Injectable({ providedIn: 'root' })
export class AppStore {
  private readonly api = inject(ApiService);

  readonly me = signal<Me | null>(null);
  readonly accounts = signal<Account[]>([]);
  readonly categories = signal<Category[]>([]);
  readonly loaded = signal(false);
  readonly loadError = signal(false);

  /** Incrementa a cada alteração de lançamentos; telas reagem a isso para recarregar. */
  readonly txVersion = signal(0);
  readonly sheetOpen = signal(false);
  /** Lançamento em edição (null = novo lançamento). */
  readonly editing = signal<Transaction | null>(null);
  readonly toast = signal<string | null>(null);
  private toastTimer?: ReturnType<typeof setTimeout>;

  async load(): Promise<void> {
    this.loadError.set(false);
    try {
      this.me.set(await this.api.me()); // /me cria contas e categorias padrão no primeiro acesso
      const [accounts, categories] = await Promise.all([this.api.listAccounts(), this.api.listCategories()]);
      this.accounts.set(accounts);
      this.categories.set(categories);
      this.loaded.set(true);
    } catch {
      this.loadError.set(true);
    }
  }

  async refreshAccounts() { this.accounts.set(await this.api.listAccounts()); }
  async refreshCategories() { this.categories.set(await this.api.listCategories()); }
  async refreshMe() { this.me.set(await this.api.me()); }

  bump() { this.txVersion.update((v) => v + 1); }
  openAdd() { this.sheetOpen.set(true); }
  openEdit(tx: Transaction) { this.editing.set(tx); this.sheetOpen.set(true); }
  closeAdd() { this.sheetOpen.set(false); this.editing.set(null); }

  showToast(message: string) {
    clearTimeout(this.toastTimer);
    this.toast.set(message);
    this.toastTimer = setTimeout(() => this.toast.set(null), 3000);
  }
}
