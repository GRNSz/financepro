import { toCsvCell } from './csv.js';

describe('toCsvCell', () => {
  it.each(['=1+1', '+SUM(A1)', '-2+3', '@cmd', '\tfoo'])('neutralizes formula starter %j', (v) => {
    expect(toCsvCell(v).startsWith("'")).toBe(true);
  });
  it('keeps the apostrophe guard when the cell also needs quoting', () => {
    expect(toCsvCell('=HYPERLINK("x")')).toContain("'=HYPERLINK");
  });
  it('escapes commas, quotes and newlines', () => {
    expect(toCsvCell('a,"b"')).toBe('"a,""b"""');
    expect(toCsvCell('l1\nl2')).toBe('"l1\nl2"');
  });
  it('leaves plain text untouched', () => {
    expect(toCsvCell('Mercado')).toBe('Mercado');
  });
});
