const BRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const MAX_CENTS = 999_999_999; // mesmo teto da API

export function formatMoney(cents: number): string {
  return BRL.format(cents / 100).replace(/ /g, ' ');
}

/** Receita com "+", despesa com o sinal de menos "−": o sinal carrega o significado, não só a cor. */
export function signedMoney(cents: number, type: 'income' | 'expense'): string {
  return `${type === 'income' ? '+' : '−'} ${formatMoney(Math.abs(cents))}`;
}

/** "12,5" → 1250 · "1.234,56" → 123456 · "1.234" → 123400. Retorna null se não for um valor válido. */
export function parseMoneyInput(text: string): number | null {
  let s = text.replace(/R\$/g, '').replace(/\s/g, '');
  if (!s) return null;
  if (s.includes(',')) {
    if ((s.match(/,/g) ?? []).length > 1) return null;
    s = s.replace(/\./g, '').replace(',', '.');
  } else if (s.includes('.') && !/^\d+\.\d{1,2}$/.test(s)) {
    s = s.replace(/\./g, ''); // pontos como separador de milhar
  }
  const m = s.match(/^(\d+)(?:\.(\d{1,2}))?$/);
  if (!m) return null;
  const cents = Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0') || 0);
  return cents > MAX_CENTS ? null : cents;
}
