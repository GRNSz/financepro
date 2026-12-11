import { formatMoney, parseMoneyInput, signedMoney } from './money';

describe('money', () => {
  it('formats cents as BRL with a normal space', () => {
    expect(formatMoney(123456)).toBe('R$ 1.234,56');
    expect(formatMoney(0)).toBe('R$ 0,00');
    expect(formatMoney(99)).toBe('R$ 0,99');
  });
  it('shows income with + and expense with the minus sign −', () => {
    expect(signedMoney(1250, 'income')).toBe('+ R$ 12,50');
    expect(signedMoney(1250, 'expense')).toBe('− R$ 12,50');
  });
  it.each([
    ['12,5', 1250], ['12', 1200], ['1.234,56', 123456], ['0,99', 99], ['R$ 7,00', 700], ['12.5', 1250], ['1.234', 123400],
  ])('parses %j as %i cents', (text, cents) => {
    expect(parseMoneyInput(text)).toBe(cents);
  });
  it.each(['', '   ', '-5', 'abc', '12,345', '1,2,3', '9999999999'])('rejects %j', (text) => {
    expect(parseMoneyInput(text)).toBeNull();
  });
});
