import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ApiError, ApiService, Transaction } from '../../core/api.service';
import { AppStore } from '../../core/store';
import { signedMoney } from '../../shared/money';
import { currentMonthBRT, monthLabel, shiftMonth } from '../../shared/month';

interface Day { date: string; label: string; items: Transaction[] }

@Component({
  selector: 'app-transactions',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './transactions.component.html',
  styleUrl: './transactions.component.scss',
})
export class TransactionsComponent {
  private readonly api = inject(ApiService);
  protected readonly store = inject(AppStore);

  readonly month = signal(currentMonthBRT());
  readonly categoryId = signal('');
  readonly accountId = signal('');
  readonly items = signal<Transaction[]>([]);
  readonly state = signal<'loading' | 'ready' | 'limit' | 'error'>('loading');
  readonly limitMessage = signal('');
  readonly openId = signal<string | null>(null);
  readonly confirmId = signal<string | null>(null);
  readonly busy = signal(false);
  private requestId = 0;

  readonly label = computed(() => monthLabel(this.month()));
  readonly activeAccounts = computed(() => this.store.accounts().filter((a) => !a.archived));
  readonly canCsv = computed(() => !!this.store.me()?.limits.csv);
  readonly days = computed<Day[]>(() => {
    const byDay = new Map<string, Transaction[]>();
    for (const t of this.items()) byDay.set(t.date, [...(byDay.get(t.date) ?? []), t]);
    return [...byDay].map(([date, items]) => ({ date, label: dayLabel(date), items }));
  });

  protected readonly signed = signedMoney;

  constructor() {
    effect(() => {
      const month = this.month();
      const filters = { categoryId: this.categoryId() || undefined, accountId: this.accountId() || undefined };
      this.store.txVersion();
      if (!this.store.loaded()) return;
      untracked(() => void this.load(month, filters));
    });
  }

  go(delta: number) { this.month.update((m) => shiftMonth(m, delta)); }
  categoryName(id: string) { return this.store.categories().find((c) => c.id === id)?.name ?? 'Sem categoria'; }
  categoryColor(id: string) { return this.store.categories().find((c) => c.id === id)?.color ?? '#7A8794'; }
  toggle(id: string) { this.openId.update((cur) => (cur === id ? null : id)); this.confirmId.set(null); }
  edit(t: Transaction) { this.store.openEdit(t); }

  async remove(t: Transaction) {
    this.busy.set(true);
    try {
      await this.api.deleteTransaction(t.id);
      this.confirmId.set(null);
      this.openId.set(null);
      this.store.showToast('Lançamento excluído');
      this.store.bump();
    } catch (e: any) {
      this.store.showToast(e?.message || 'Não foi possível excluir.');
    } finally {
      this.busy.set(false);
    }
  }

  async exportCsv() {
    try {
      const text = await this.api.exportCsv(this.month());
      const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `lancamentos-${this.month()}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e: any) {
      this.store.showToast(e?.message || 'Não foi possível exportar.');
    }
  }

  private async load(month: string, filters: { categoryId?: string; accountId?: string }) {
    const id = ++this.requestId;
    this.state.set('loading');
    try {
      const list = await this.api.listTransactions(month, filters);
      if (id !== this.requestId) return;
      this.items.set(list);
      this.state.set('ready');
    } catch (e) {
      if (id !== this.requestId) return;
      if (e instanceof ApiError && e.code === 'LIMIT_HISTORY') {
        this.limitMessage.set(e.message);
        this.state.set('limit');
      } else {
        this.state.set('error');
      }
    }
  }

  retry() { void this.load(this.month(), { categoryId: this.categoryId() || undefined, accountId: this.accountId() || undefined }); }
}

function dayLabel(date: string): string {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
}
