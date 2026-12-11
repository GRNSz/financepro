import { ChangeDetectionStrategy, Component, ElementRef, computed, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { ApiService, TxType } from '../../core/api.service';
import { AppStore } from '../../core/store';
import { formatMoney, parseMoneyInput } from '../../shared/money';
import { todayBRT } from '../../shared/month';

@Component({
  selector: 'app-quick-add',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './quick-add.sheet.html',
  styleUrl: './quick-add.sheet.scss',
})
export class QuickAddSheet {
  protected readonly store = inject(AppStore);
  private readonly api = inject(ApiService);
  private readonly amountEl = viewChild<ElementRef<HTMLInputElement>>('amountInput');
  private readonly dialogEl = viewChild<ElementRef<HTMLElement>>('dialog');

  readonly type = signal<TxType>('expense');
  readonly amountText = signal('');
  readonly categoryId = signal('');
  readonly date = signal(todayBRT());
  readonly note = signal('');
  readonly accountId = signal('');
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);

  readonly categories = computed(() => this.store.categories().filter((c) => c.type === this.type()));
  readonly accounts = computed(() => this.store.accounts().filter((a) => !a.archived));

  constructor() {
    effect(() => {
      if (this.store.sheetOpen()) {
        untracked(() => this.reset());
        setTimeout(() => this.amountEl()?.nativeElement.focus(), 0);
      }
    });
  }

  private lastCategory(type: TxType): string {
    const saved = localStorage.getItem(`fp.lastCategory.${type}`);
    const list = this.store.categories().filter((c) => c.type === type);
    return list.find((c) => c.id === saved)?.id ?? list[0]?.id ?? '';
  }

  private reset() {
    const editing = this.store.editing();
    if (editing) {
      this.type.set(editing.type);
      this.amountText.set(formatMoney(editing.amountCents).replace(/^R\$ /, ''));
      this.categoryId.set(editing.categoryId);
      this.date.set(editing.date);
      this.note.set(editing.note ?? '');
      this.accountId.set(editing.accountId);
      this.error.set(null);
      return;
    }
    this.type.set('expense');
    this.amountText.set('');
    this.note.set('');
    this.error.set(null);
    this.date.set(todayBRT());
    this.categoryId.set(this.lastCategory('expense'));
    const saved = localStorage.getItem('fp.lastAccount');
    this.accountId.set(this.accounts().find((a) => a.id === saved)?.id ?? this.accounts()[0]?.id ?? '');
  }

  setType(type: TxType) {
    this.type.set(type);
    this.categoryId.set(this.lastCategory(type));
  }

  close() { this.store.closeAdd(); }

  onKeydown(e: KeyboardEvent) {
    if (e.key === 'Escape') return this.close();
    if (e.key !== 'Tab') return;
    // Mantém o foco dentro do diálogo.
    const focusable = this.dialogEl()?.nativeElement.querySelectorAll<HTMLElement>('button, input, select, [href]');
    if (!focusable?.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }

  async submit() {
    if (this.busy()) return;
    const cents = parseMoneyInput(this.amountText());
    if (!cents || cents <= 0) return this.error.set('Informe um valor maior que zero.');
    if (!this.categoryId()) return this.error.set('Escolha uma categoria.');
    if (!this.accountId()) return this.error.set('Crie uma conta em Ajustes para lançar.');
    this.busy.set(true);
    this.error.set(null);
    try {
      const note = this.note().trim();
      const dto = {
        type: this.type(), amountCents: cents, date: this.date(),
        accountId: this.accountId(), categoryId: this.categoryId(), ...(note ? { note } : {}),
      };
      const editing = this.store.editing();
      if (editing) await this.api.updateTransaction(editing.id, { ...dto, note: note || undefined });
      else await this.api.createTransaction(dto);
      localStorage.setItem(`fp.lastCategory.${this.type()}`, this.categoryId());
      localStorage.setItem('fp.lastAccount', this.accountId());
      this.store.closeAdd();
      this.store.bump();
      this.store.showToast(editing ? 'Lançamento atualizado' : 'Lançamento salvo');
    } catch (e: any) {
      this.error.set(e?.message || 'Não foi possível salvar. Tente de novo.');
    } finally {
      this.busy.set(false);
    }
  }
}
