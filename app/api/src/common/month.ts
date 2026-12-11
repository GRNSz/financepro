import { BadRequestException, ForbiddenException } from '@nestjs/common';

export const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const BRT_OFFSET_MS = 3 * 3600_000; // Brasília (UTC-3, sem horário de verão)

const idx = (month: string) => Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1;

export function parseMonth(month: unknown): string {
  if (typeof month !== 'string' || !MONTH_RE.test(month)) {
    throw new BadRequestException('month deve estar no formato YYYY-MM');
  }
  return month;
}

export function currentMonth(nowMs: number): string {
  const d = new Date(nowMs - BRT_OFFSET_MS);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

/** Janela do plano grátis: mês atual + (historyMonths - 1) anteriores. Futuro é sempre liberado. */
export function assertMonthAllowed(month: string, historyMonths: number | null, nowMs: number): void {
  if (historyMonths === null) return;
  if (idx(currentMonth(nowMs)) - idx(month) >= historyMonths) {
    throw new ForbiddenException({
      code: 'LIMIT_HISTORY',
      message: 'O plano grátis mostra os últimos 12 meses.',
    });
  }
}
