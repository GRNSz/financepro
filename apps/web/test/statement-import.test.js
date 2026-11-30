import assert from 'node:assert/strict';
import test from 'node:test';
import { parseStatementFile, statementImportPreview } from '../src/lib/statement-import.js';

test('parses common CSV headers, Brazilian dates, and signed amounts', () => {
  const entries = parseStatementFile('extrato.csv', 'Data;Descrição;Valor\n10/08/2026;Supermercado;-256,80\n11/08/2026;Salário;5800,00');

  assert.deepEqual(entries, [
    { occurredOn: '2026-08-10', description: 'Supermercado', amountCents: -25680 },
    { occurredOn: '2026-08-11', description: 'Salário', amountCents: 580000 }
  ]);
});

test('parses OFX transactions and suggests likely duplicate transactions', () => {
  const entries = parseStatementFile('extrato.ofx', '<STMTTRN><DTPOSTED>20260810<TRNAMT>-256.80<MEMO>Supermercado Central</STMTTRN>');
  const preview = statementImportPreview(entries, [{ id: 'transaction_market', accountId: 'account_main', direction: 'expense', occurredOn: '2026-08-10', amountCents: 25680, description: 'Supermercado' }], 'account_main');

  assert.equal(entries[0].occurredOn, '2026-08-10');
  assert.equal(preview[0].match.id, 'transaction_market');
});
