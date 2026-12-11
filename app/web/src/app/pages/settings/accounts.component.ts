import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { Account, ApiError, ApiService } from '../../core/api.service';
import { AppStore } from '../../core/store';
import { formatMoney, parseMoneyInput } from '../../shared/money';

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
  readonly balanceText = signal('');
  readonly editId = signal<string | null>(null);
  readonly editName = signal('');
  readonly editBalance = signal('');
  readonly error = signal<string | null>(null);
  readonly confirmId = signal<string | null>(null);
  readonly busy = signal(false);
  readonly active = computed(() => this.store.accounts().filter((a) => !a.archived));
  readonly archived = signal<Account[]>([]);

  protected readonly formatMoney = formatMoney;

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
      const balance = this.balanceText().trim() ? parseSigned(this.balanceText()) : 0;
      if (balance === null) { this.error.set('Saldo inicial inválido.'); return; }
      await this.api.createAccount({ name, initialBalanceCents: balance });
      this.name.set('');
      this.balanceText.set('');
      await this.store.refreshAccounts();
    } catch (e) {
      this.error.set(this.limitMessage(e));
    } finally {
      this.busy.set(false);
    }
  }

  startEdit(a: Account) {
    this.editId.set(a.id);
    this.editName.set(a.name);
    this.editBalance.set(formatSigned(a.initialBalanceCents));
    this.error.set(null);
  }

  async saveEdit() {
    const id = this.editId();
    const name = this.editName().trim();
    if (!id || !name || this.busy()) return;
    const balance = parseSigned(this.editBalance());
    if (balance === null) { this.error.set('Saldo inicial inválido.'); return; }
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.api.updateAccount(id, { name, initialBalanceCents: balance });
      this.editId.set(null);
      await this.store.refreshAccounts();
    } catch (e) {
      this.error.set((e as Error).message || 'Não foi possível salvar a conta.');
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

/** "-1.234,50" → -123450 · vazio → 0 · inválido → null. */
function parseSigned(text: string): number | null {
  const t = text.trim();
  if (!t) return 0;
  const neg = t.startsWith('-') || t.startsWith('−');
  const cents = parseMoneyInput(t.replace(/^[-−]/, ''));
  return cents === null ? null : neg ? -cents : cents;
}

function formatSigned(cents: number): string {
  return (cents < 0 ? '-' : '') + formatMoney(Math.abs(cents)).replace(/^R\$\s?/, '');
}
