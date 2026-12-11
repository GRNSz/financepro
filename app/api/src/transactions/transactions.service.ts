import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { FieldValue } from 'firebase-admin/firestore';
import { FirebaseService } from '../firebase/firebase.service.js';
import { EntitlementService } from '../entitlement/entitlement.service.js';
import { AccountsService } from '../accounts/accounts.service.js';
import { CategoriesService } from '../categories/categories.service.js';
import { assertMonthAllowed } from '../common/month.js';
import { toCsvCell } from './csv.js';
import type { CreateTransactionDto, UpdateTransactionDto } from './dto.js';

export interface Transaction {
  id: string;
  type: 'income' | 'expense';
  amountCents: number;
  date: string;
  accountId: string;
  categoryId: string;
  note?: string;
  createdAt: number;
}

@Injectable()
export class TransactionsService {
  now: () => number = () => Date.now();

  constructor(
    private readonly firebase: FirebaseService,
    private readonly entitlement: EntitlementService,
    private readonly accounts: AccountsService,
    private readonly categories: CategoriesService,
  ) {}

  private col(uid: string) {
    return this.firebase.db().collection('users').doc(uid).collection('transactions');
  }

  private async getOrThrow(uid: string, id: string): Promise<Transaction> {
    const snap = await this.col(uid).doc(id).get();
    if (!snap.exists) throw new NotFoundException();
    return this.toModel(snap.id, snap.data()!);
  }

  private toModel(id: string, data: FirebaseFirestore.DocumentData): Transaction {
    const { month: _month, ...rest } = data;
    return { id, ...(rest as Omit<Transaction, 'id'>) };
  }

  /** Conta e categoria devem ser do usuário (404), a conta não pode estar arquivada e o tipo deve bater. */
  private async assertRefs(
    uid: string,
    t: Pick<Transaction, 'type' | 'accountId' | 'categoryId'>,
    opts: { allowArchivedAccount?: boolean } = {},
  ) {
    const account = await this.accounts.getOrThrow(uid, t.accountId);
    // Lançamentos antigos de uma conta arquivada continuam editáveis; só não se pode mover algo PARA ela.
    if (account.archived && !opts.allowArchivedAccount) throw new BadRequestException('Conta arquivada.');
    const category = await this.categories.getOrThrow(uid, t.categoryId);
    if (category.type !== t.type) throw new BadRequestException('Categoria incompatível com o tipo do lançamento.');
  }

  private async allowedMonth(uid: string, month: string) {
    const limits = await this.entitlement.limitsFor(uid);
    assertMonthAllowed(month, limits.historyMonths, this.now());
    return limits;
  }

  async listMonth(uid: string, month: string): Promise<Transaction[]> {
    await this.allowedMonth(uid, month);
    const snap = await this.col(uid).where('month', '==', month).get();
    return snap.docs
      .map((d) => this.toModel(d.id, d.data()))
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
  }

  async list(uid: string, q: { month: string; categoryId?: string; accountId?: string }) {
    const all = await this.listMonth(uid, q.month);
    return all.filter(
      (t) => (!q.categoryId || t.categoryId === q.categoryId) && (!q.accountId || t.accountId === q.accountId),
    );
  }

  async create(uid: string, dto: CreateTransactionDto): Promise<Transaction> {
    await this.assertRefs(uid, dto);
    const data: Omit<Transaction, 'id'> = {
      type: dto.type,
      amountCents: dto.amountCents,
      date: dto.date,
      accountId: dto.accountId,
      categoryId: dto.categoryId,
      ...(dto.note ? { note: dto.note } : {}),
      createdAt: this.now(),
    };
    const ref = await this.col(uid).add({ ...data, month: dto.date.slice(0, 7) });
    return { id: ref.id, ...data };
  }

  async update(uid: string, id: string, dto: UpdateTransactionDto): Promise<Transaction> {
    const current = await this.getOrThrow(uid, id);
    const { note, ...rest } = dto;
    const patch = Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== undefined && v !== null));
    const merged = { ...current, ...patch } as Transaction;
    await this.assertRefs(uid, merged, { allowArchivedAccount: merged.accountId === current.accountId });
    await this.col(uid)
      .doc(id)
      .update({
        ...patch,
        ...(note === undefined ? {} : { note: note ? note : FieldValue.delete() }),
        month: merged.date.slice(0, 7),
      });
    return this.getOrThrow(uid, id);
  }

  async remove(uid: string, id: string): Promise<void> {
    await this.getOrThrow(uid, id);
    await this.col(uid).doc(id).delete();
  }

  async exportCsv(uid: string, month: string): Promise<string> {
    const limits = await this.allowedMonth(uid, month);
    if (!limits.csv) {
      throw new ForbiddenException({ code: 'PREMIUM_REQUIRED', message: 'Exportar CSV é um recurso Premium.' });
    }
    const [txs, cats, accs] = await Promise.all([
      this.listMonth(uid, month),
      this.categories.list(uid),
      this.accounts.list(uid, true),
    ]);
    const catName = new Map(cats.map((c) => [c.id, c.name]));
    const accName = new Map(accs.map((a) => [a.id, a.name]));
    const rows = txs.map((t) =>
      [
        t.date,
        t.type,
        (t.amountCents / 100).toFixed(2).replace('.', ','),
        toCsvCell(catName.get(t.categoryId) ?? ''),
        toCsvCell(accName.get(t.accountId) ?? ''),
        toCsvCell(t.note ?? ''),
      ].join(';'),
    );
    // BOM + ';' + decimal com vírgula: abre corretamente no Excel em português.
    return '\uFEFF' + ['date;type;amount;category;account;note', ...rows].join('\r\n') + '\r\n';
  }
}
