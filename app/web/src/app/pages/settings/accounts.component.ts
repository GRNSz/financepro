import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { Account, ApiError, ApiService } from '../../core/api.service';
import { AppStore } from '../../core/store';

@Component({
  selector: 'app-accounts',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './accounts.component.html',
  styleUrl: './settings.shared.scss',
})
export class AccountsComponent implements OnInit {
  private readonly api = inject(ApiService);
  protected readonly store = inject(AppStore);

  readonly name = signal('');
  readonly error = signal<string | null>(null);
  readonly confirmId = signal<string | null>(null);
  readonly busy = signal(false);
  readonly active = computed(() => this.store.accounts().filter((a) => !a.archived));
  readonly archived = signal<Account[]>([]);

  ngOnInit() { void this.loadArchived(); }

  private async loadArchived() {
    try {
      this.archived.set((await this.api.listAccounts(true)).filter((a) => a.archived));
    } catch {
      this.archived.set([]); // a lista de arquivadas é acessória: falhar não deve atrapalhar a tela
    }
  }

  private limitMessage(e: unknown): string {
    return e instanceof ApiError && e.code === 'LIMIT_ACCOUNTS'
      ? 'Você atingiu o limite de contas do plano grátis. O Premium libera contas ilimitadas.'
      : (e as Error).message || 'Não foi possível concluir.';
  }

  async restore(id: string) {
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.api.updateAccount(id, { archived: false });
      await this.store.refreshAccounts();
      await this.loadArchived();
    } catch (e) {
      this.error.set(this.limitMessage(e));
    } finally {
      this.busy.set(false);
    }
  }

  async add() {
    const name = this.name().trim();
    if (!name || this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.api.createAccount({ name, initialBalanceCents: 0 });
      this.name.set('');
      await this.store.refreshAccounts();
    } catch (e) {
      this.error.set(this.limitMessage(e));
    } finally {
      this.busy.set(false);
    }
  }

  async archive(id: string) {
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.api.archiveAccount(id);
      this.confirmId.set(null);
      await this.store.refreshAccounts();
      await this.loadArchived();
    } catch (e) {
      this.error.set((e as Error).message || 'Não foi possível arquivar a conta.');
    } finally {
      this.busy.set(false);
    }
  }
}
