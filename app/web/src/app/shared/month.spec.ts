import { currentMonthBRT, monthLabel, shiftMonth, todayBRT } from './month';

describe('month helpers', () => {
  it('shifts across year boundaries', () => {
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
    expect(shiftMonth('2026-05', 0)).toBe('2026-05');
  });
  it('uses Brasília time (UTC-3) for today', () => {
    expect(todayBRT(Date.UTC(2026, 0, 1, 1))).toBe('2025-12-31');
    expect(currentMonthBRT(Date.UTC(2026, 0, 1, 1))).toBe('2025-12');
  });
  it('labels a month in pt-BR', () => {
    expect(monthLabel('2026-12')).toBe('dezembro de 2026');
  });
});
