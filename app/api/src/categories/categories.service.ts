import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { FirebaseService } from '../firebase/firebase.service.js';
import type { CreateCategoryDto, UpdateCategoryDto } from './dto.js';

export interface Category {
  id: string;
  name: string;
  type: 'income' | 'expense';
  color: string;
}

@Injectable()
export class CategoriesService {
  constructor(private readonly firebase: FirebaseService) {}

  private userRef(uid: string) {
    return this.firebase.db().collection('users').doc(uid);
  }

  async list(uid: string): Promise<Category[]> {
    const snap = await this.userRef(uid).collection('categories').get();
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<Category, 'id'>) }))
      .sort((a, b) => a.type.localeCompare(b.type) || a.name.localeCompare(b.name));
  }

  /** 404 se a categoria não existir para este usuário (cobre IDOR). */
  async getOrThrow(uid: string, id: string): Promise<Category> {
    const snap = await this.userRef(uid).collection('categories').doc(id).get();
    if (!snap.exists) throw new NotFoundException();
    return { id: snap.id, ...(snap.data() as Omit<Category, 'id'>) };
  }

  async create(uid: string, dto: CreateCategoryDto): Promise<Category> {
    const data = { name: dto.name, type: dto.type, color: dto.color };
    const ref = await this.userRef(uid).collection('categories').add(data);
    return { id: ref.id, ...data };
  }

  async update(uid: string, id: string, dto: UpdateCategoryDto): Promise<Category> {
    await this.getOrThrow(uid, id);
    const patch = Object.fromEntries(Object.entries(dto).filter(([, v]) => v !== undefined && v !== null));
    if (Object.keys(patch).length) await this.userRef(uid).collection('categories').doc(id).update(patch);
    return this.getOrThrow(uid, id);
  }

  async remove(uid: string, id: string): Promise<void> {
    await this.getOrThrow(uid, id);
    const used = await this.userRef(uid).collection('transactions').where('categoryId', '==', id).limit(1).get();
    if (!used.empty) {
      throw new ConflictException({ code: 'CATEGORY_IN_USE', message: 'Categoria em uso por lançamentos.' });
    }
    await this.userRef(uid).collection('categories').doc(id).delete();
  }
}
