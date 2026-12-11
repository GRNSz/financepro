import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { FirebaseService } from '../firebase/firebase.service.js';
import { EntitlementService } from '../entitlement/entitlement.service.js';
import type { CreateAccountDto, UpdateAccountDto } from './dto.js';

export interface Account {
  id: string;
  name: string;
  initialBalanceCents: number;
  archived: boolean;
}

@Injectable()
export class AccountsService {
  constructor(
    private readonly firebase: FirebaseService,
    private readonly entitlement: EntitlementService,
  ) {}

  private col(uid: string) {
    return this.firebase.db().collection('users').doc(uid).collection('accounts');
  }

  async list(uid: string, includeArchived: boolean): Promise<Account[]> {
    const snap = await this.col(uid).get();
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<Account, 'id'>) }))
      .filter((a) => includeArchived || !a.archived)
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  /** Lança 404 se a conta não existir para este usuário (cobre IDOR). */
  async getOrThrow(uid: string, id: string): Promise<Account> {
    const snap = await this.col(uid).doc(id).get();
    if (!snap.exists) throw new NotFoundException();
    return { id: snap.id, ...(snap.data() as Omit<Account, 'id'>) };
  }

  private async assertRoomForActive(uid: string): Promise<void> {
    const { maxActiveAccounts } = await this.entitlement.limitsFor(uid);
    if (maxActiveAccounts === null) return;
    if ((await this.list(uid, false)).length >= maxActiveAccounts) {
      throw new ForbiddenException({ code: 'LIMIT_ACCOUNTS', message: 'Limite de contas do plano grátis atingido.' });
    }
  }

  async create(uid: string, dto: CreateAccountDto): Promise<Account> {
    await this.assertRoomForActive(uid);
    const data = { name: dto.name, initialBalanceCents: dto.initialBalanceCents, archived: false };
    const ref = await this.col(uid).add(data);
    return { id: ref.id, ...data };
  }

  async update(uid: string, id: string, dto: UpdateAccountDto): Promise<Account> {
    const current = await this.getOrThrow(uid, id);
    if (dto.archived === false && current.archived) await this.assertRoomForActive(uid); // restaurar ocupa uma vaga
    const patch = Object.fromEntries(Object.entries(dto).filter(([, v]) => v !== undefined && v !== null));
    if (Object.keys(patch).length) await this.col(uid).doc(id).update(patch);
    return this.getOrThrow(uid, id);
  }

  async archive(uid: string, id: string): Promise<void> {
    await this.getOrThrow(uid, id);
    await this.col(uid).doc(id).update({ archived: true });
  }
}
