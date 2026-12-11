import { assertMonthAllowed, parseMonth, currentMonth } from './month.js';

const NOW = Date.UTC(2026, 11, 11, 15); // 2026-12-11 12:00 BRT

describe('month helpers', () => {
  it('accepts valid YYYY-MM and rejects the rest', () => {
    expect(parseMonth('2026-02')).toBe('2026-02');
    for (const bad of ['2026-13', '2026-00', '26-01', '2026-1', '', 'abc', undefined as any]) {
      expect(() => parseMonth(bad)).toThrow();
    }
  });
  it('currentMonth uses Brasília time (UTC-3)', () => {
    expect(currentMonth(Date.UTC(2026, 0, 1, 1))).toBe('2025-12'); // 22h do dia 31/12 em BRT
    expect(currentMonth(NOW)).toBe('2026-12');
  });
  it('free window is the current month plus the 11 before it', () => {
    expect(() => assertMonthAllowed('2026-12', 12, NOW)).not.toThrow();
    expect(() => assertMonthAllowed('2026-01', 12, NOW)).not.toThrow(); // 11 meses atrás
    expect(() => assertMonthAllowed('2025-12', 12, NOW)).toThrow(); // 12 meses atrás
    expect(() => assertMonthAllowed('2025-11', 12, NOW)).toThrow(); // 13 meses atrás
    expect(() => assertMonthAllowed('2030-01', 12, NOW)).not.toThrow(); // futuro liberado
  });
  it('null history means unlimited', () => {
    expect(() => assertMonthAllowed('2010-01', null, NOW)).not.toThrow();
  });
});
