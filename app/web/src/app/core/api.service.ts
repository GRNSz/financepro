import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';

export interface Limits { maxActiveAccounts: number | null; historyMonths: number | null; csv: boolean }
export interface Me { uid: string; displayName: string; currency: 'BRL'; plan: 'free' | 'premium'; limits: Limits }
export interface Account { id: string; name: string; initialBalanceCents: number; archived: boolean }
export interface Category { id: string; name: string; type: 'income' | 'expense'; color: string }
export type TxType = 'income' | 'expense';
export interface Transaction {
  id: string; type: TxType; amountCents: number; date: string;
  accountId: string; categoryId: string; note?: string; createdAt: number;
}
export type NewTransaction = Omit<Transaction, 'id' | 'createdAt'>;
export interface Summary {
  month: string; incomeCents: number; expenseCents: number; balanceCents: number; accountsBalanceCents: number;
  byCategory: { categoryId: string; name: string; color: string; totalCents: number }[];
}

/** Erro da API já normalizado: `code` (ex.: LIMIT_ACCOUNTS) e `message`. */
export class ApiError extends Error {
  constructor(public status: number, public code: string | undefined, message: string) {
    super(message);
  }
}

@Injectable({ providedIn: 'root' })
export class ApiService {
  private readonly http = inject(HttpClient);
  private readonly base = environment.apiBase;

  private async call<T>(obs: import('rxjs').Observable<T>): Promise<T> {
    try {
      return await firstValueFrom(obs);
    } catch (e: any) {
      const body = e?.error ?? {};
      const message = Array.isArray(body.message) ? body.message.join(', ') : (body.message ?? 'Algo deu errado.');
      throw new ApiError(e?.status ?? 0, body.code, message);
    }
  }

  me() { return this.call(this.http.get<Me>(`${this.base}/me`)); }
  deleteMe() { return this.call(this.http.delete<void>(`${this.base}/me`)); }

  summary(month: string) { return this.call(this.http.get<Summary>(`${this.base}/summary`, { params: { month } })); }

  listTransactions(month: string, filters: { categoryId?: string; accountId?: string } = {}) {
    let params = new HttpParams().set('month', month);
    if (filters.categoryId) params = params.set('categoryId', filters.categoryId);
    if (filters.accountId) params = params.set('accountId', filters.accountId);
    return this.call(this.http.get<Transaction[]>(`${this.base}/transactions`, { params }));
  }
  createTransaction(dto: NewTransaction) { return this.call(this.http.post<Transaction>(`${this.base}/transactions`, dto)); }
  updateTransaction(id: string, dto: Partial<NewTransaction>) { return this.call(this.http.patch<Transaction>(`${this.base}/transactions/${id}`, dto)); }
  deleteTransaction(id: string) { return this.call(this.http.delete<void>(`${this.base}/transactions/${id}`)); }
  exportCsv(month: string) {
    return this.call(this.http.get(`${this.base}/transactions/export.csv`, { params: { month }, responseType: 'text' }));
  }

  listAccounts(includeArchived = false) {
    return this.call(this.http.get<Account[]>(`${this.base}/accounts`, { params: { archived: includeArchived } }));
  }
  createAccount(dto: { name: string; initialBalanceCents: number }) { return this.call(this.http.post<Account>(`${this.base}/accounts`, dto)); }
  updateAccount(id: string, dto: { name?: string; initialBalanceCents?: number; archived?: boolean }) { return this.call(this.http.patch<Account>(`${this.base}/accounts/${id}`, dto)); }
  archiveAccount(id: string) { return this.call(this.http.delete<void>(`${this.base}/accounts/${id}`)); }

  listCategories() { return this.call(this.http.get<Category[]>(`${this.base}/categories`)); }
  createCategory(dto: { name: string; type: TxType; color: string }) { return this.call(this.http.post<Category>(`${this.base}/categories`, dto)); }
  updateCategory(id: string, dto: { name?: string; color?: string }) { return this.call(this.http.patch<Category>(`${this.base}/categories/${id}`, dto)); }
  deleteCategory(id: string) { return this.call(this.http.delete<void>(`${this.base}/categories/${id}`)); }

  checkout(interval: 'month' | 'year') { return this.call(this.http.post<{ url: string }>(`${this.base}/billing/checkout`, { interval })); }
  portal() { return this.call(this.http.post<{ url: string }>(`${this.base}/billing/portal`, {})); }
}
