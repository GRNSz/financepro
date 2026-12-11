import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ApiError, ApiService, Summary, Transaction } from '../../core/api.service';
import { AppStore } from '../../core/store';
import { formatMoney, signedMoney } from '../../shared/money';
import { currentMonthBRT, monthLabel, shiftMonth, shortDate } from '../../shared/month';

@Component({
  selector: 'app-home',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './home.component.html',
  styleUrl: './home.component.scss',
})
export class HomeComponent {
  private readonly api = inject(ApiService);
  protected readonly store = inject(AppStore);

  readonly month = signal(currentMonthBRT());
  readonly summary = signal<Summary | null>(null);
  readonly recent = signal<Transaction[]>([]);
  readonly state = signal<'loading' | 'ready' | 'limit' | 'error'>('loading');
  readonly limitMessage = signal('');
  private requestId = 0;

  readonly label = computed(() => monthLabel(this.month()));
  readonly isEmpty = computed(() => {
    const s = this.summary();
    return !!s && s.incomeCents === 0 && s.expenseCents === 0 && this.recent().length === 0;
  });
  readonly barLabel = computed(() =>
    (this.summary()?.byCategory ?? []).map((c) => `${c.name} ${formatMoney(c.totalCents)}`).join(', '),
  );

  protected readonly money = formatMoney;
  protected readonly signed = signedMoney;
  protected readonly short = shortDate;

  constructor() {
    effect(() => {
      const month = this.month();
      this.store.txVersion();
      if (!this.store.loaded()) return;
      untracked(() => void this.load(month));
    });
  }

  go(delta: number) { this.month.update((m) => shiftMonth(m, delta)); }

  share(totalCents: number): number {
    const total = this.summary()?.expenseCents || 1;
    return (totalCents / total) * 100;
  }

  categoryName(id: string) { return this.store.categories().find((c) => c.id === id)?.name ?? 'Sem categoria'; }
  categoryColor(id: string) { return this.store.categories().find((c) => c.id === id)?.color ?? '#7A8794'; }

  private async load(month: string) {
    const id = ++this.requestId;
    this.state.set('loading');
    try {
      const [summary, txs] = await Promise.all([this.api.summary(month), this.api.listTransactions(month)]);
      if (id !== this.requestId) return;
      this.summary.set(summary);
      this.recent.set(txs.slice(0, 5));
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

  retry() { void this.load(this.month()); }
}
