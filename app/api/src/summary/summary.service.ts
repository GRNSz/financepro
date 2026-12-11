import { Injectable } from '@nestjs/common';
import { FirebaseService } from '../firebase/firebase.service.js';
import { AccountsService } from '../accounts/accounts.service.js';
import { CategoriesService } from '../categories/categories.service.js';
import { TransactionsService } from '../transactions/transactions.service.js';

@Injectable()
export class SummaryService {
  constructor(
    private readonly firebase: FirebaseService,
    private readonly transactions: TransactionsService,
    private readonly accounts: AccountsService,
    private readonly categories: CategoriesService,
  ) {}

  async forMonth(uid: string, month: string) {
    const txs = await this.transactions.listMonth(uid, month); // aplica a janela de histórico do plano
    let incomeCents = 0;
    let expenseCents = 0;
    const perCategory = new Map<string, number>();
    for (const t of txs) {
      if (t.type === 'income') incomeCents += t.amountCents;
      else {
        expenseCents += t.amountCents;
        perCategory.set(t.categoryId, (perCategory.get(t.categoryId) ?? 0) + t.amountCents);
      }
    }
    const cats = new Map((await this.categories.list(uid)).map((c) => [c.id, c]));
    const byCategory = [...perCategory]
      .map(([categoryId, totalCents]) => ({
        categoryId,
        name: cats.get(categoryId)?.name ?? 'Sem categoria',
        color: cats.get(categoryId)?.color ?? '#7A8794',
        totalCents,
      }))
      .sort((a, b) => b.totalCents - a.totalCents);

    return {
      month,
      incomeCents,
      expenseCents,
      balanceCents: incomeCents - expenseCents,
      accountsBalanceCents: await this.accountsBalance(uid, month),
      byCategory,
    };
  }

  /** Saldos iniciais das contas ativas + todos os lançamentos dessas contas até o fim do mês. */
  private async accountsBalance(uid: string, month: string): Promise<number> {
    const active = await this.accounts.list(uid, false);
    const activeIds = new Set(active.map((a) => a.id));
    let total = active.reduce((sum, a) => sum + a.initialBalanceCents, 0);
    const snap = await this.firebase
      .db()
      .collection('users')
      .doc(uid)
      .collection('transactions')
      .where('date', '<=', `${month}-31`)
      .get();
    for (const d of snap.docs) {
      const t = d.data() as { type: string; amountCents: number; accountId: string };
      if (!activeIds.has(t.accountId)) continue;
      total += t.type === 'income' ? t.amountCents : -t.amountCents;
    }
    return total;
  }
}
