const BRT_OFFSET_MS = 3 * 3600_000; // Brasília (UTC-3)

export function todayBRT(nowMs: number = Date.now()): string {
  return new Date(nowMs - BRT_OFFSET_MS).toISOString().slice(0, 10);
}

export function currentMonthBRT(nowMs: number = Date.now()): string {
  return todayBRT(nowMs).slice(0, 7);
}

export function shiftMonth(month: string, delta: number): string {
  const idx = Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1 + delta;
  return `${Math.floor(idx / 12)}-${String((idx % 12) + 1).padStart(2, '0')}`;
}

export function monthLabel(month: string): string {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' });
}

export function shortDate(date: string): string {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('pt-BR', { day: 'numeric', month: 'short', timeZone: 'UTC' }).replace('.', '');
}
