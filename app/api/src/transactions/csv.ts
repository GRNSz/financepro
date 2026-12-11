/** Escapa uma célula CSV e neutraliza injeção de fórmula (=, +, -, @, tab, CR). */
export function toCsvCell(value: string): string {
  let v = value;
  if (/^[=+\-@\t\r]/.test(v)) v = `'${v}`;
  if (/[",\n\r]/.test(v)) v = `"${v.replace(/"/g, '""')}"`;
  return v;
}
