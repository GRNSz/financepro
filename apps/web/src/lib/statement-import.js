function parseAmount(value) {
  const cleaned = String(value || '').trim().replace(/[^\d,.-]/g, '');
  if (!cleaned) return null;
  const decimal = cleaned.lastIndexOf(',') > cleaned.lastIndexOf('.') ? cleaned.replaceAll('.', '').replace(',', '.') : cleaned.replaceAll(',', '');
  const cents = Math.round(Number(decimal) * 100);
  return Number.isSafeInteger(cents) && cents !== 0 ? cents : null;
}

function parseDate(value) {
  const source = String(value || '').trim();
  const compact = source.match(/^(\d{4})(\d{2})(\d{2})/);
  if (compact) return `${compact[1]}-${compact[2]}-${compact[3]}`;
  const brazilian = source.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (brazilian) return `${brazilian[3]}-${brazilian[2]}-${brazilian[1]}`;
  return /^\d{4}-\d{2}-\d{2}$/.test(source) ? source : null;
}

function csvRows(source) {
  const delimiter = source.split('\n').slice(0, 3).join('\n').split(';').length > source.split('\n').slice(0, 3).join('\n').split(',').length ? ';' : ',';
  const rows = [];
  let value = '';
  let row = [];
  let quoted = false;
  for (let index = 0; index < source.length; index += 1) {
    const character = source[index];
    if (character === '"') {
      if (quoted && source[index + 1] === '"') { value += '"'; index += 1; } else quoted = !quoted;
    } else if (character === delimiter && !quoted) { row.push(value.trim()); value = ''; } else if ((character === '\n' || character === '\r') && !quoted) {
      if (character === '\r' && source[index + 1] === '\n') index += 1;
      row.push(value.trim());
      if (row.some(Boolean)) rows.push(row);
      row = []; value = '';
    } else value += character;
  }
  row.push(value.trim());
  if (row.some(Boolean)) rows.push(row);
  return rows;
}

function headerIndex(headers, aliases) {
  return headers.findIndex((header) => aliases.includes(header.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim()));
}

function parseCsv(source) {
  const [headers, ...rows] = csvRows(source);
  if (!headers) return [];
  const dateIndex = headerIndex(headers, ['data', 'date', 'transaction date', 'posting date', 'data lancamento']);
  const descriptionIndex = headerIndex(headers, ['descricao', 'description', 'historico', 'memo', 'narrative']);
  const amountIndex = headerIndex(headers, ['valor', 'amount', 'value', 'transaction amount']);
  if ([dateIndex, descriptionIndex, amountIndex].some((index) => index < 0)) return [];
  return rows.map((row) => ({ occurredOn: parseDate(row[dateIndex]), description: row[descriptionIndex]?.trim().slice(0, 140), amountCents: parseAmount(row[amountIndex]) }))
    .filter((entry) => entry.occurredOn && entry.description && entry.amountCents != null);
}

function ofxValue(block, tag) {
  return block.match(new RegExp(`<${tag}>([^<\r\n]+)`, 'i'))?.[1]?.trim() || '';
}

function parseOfx(source) {
  return [...source.matchAll(/<STMTTRN>([\s\S]*?)(?:<\/STMTTRN>|(?=<STMTTRN>|<LEDGERBAL>|$))/gi)]
    .map((match) => ({
      occurredOn: parseDate(ofxValue(match[1], 'DTPOSTED')),
      description: (ofxValue(match[1], 'MEMO') || ofxValue(match[1], 'NAME') || 'Movimento importado').slice(0, 140),
      amountCents: parseAmount(ofxValue(match[1], 'TRNAMT'))
    }))
    .filter((entry) => entry.occurredOn && entry.amountCents != null);
}

function normalizedWords(value) {
  return new Set(String(value).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/[^a-z0-9]+/).filter((word) => word.length > 2));
}

function daysApart(first, second) {
  return Math.abs((new Date(`${first}T12:00:00Z`) - new Date(`${second}T12:00:00Z`)) / 86400000);
}

function matchScore(entry, transaction) {
  if (entry.amountCents !== (transaction.direction === 'income' ? transaction.amountCents : -transaction.amountCents)) return -1;
  const dateDistance = daysApart(entry.occurredOn, transaction.occurredOn);
  if (dateDistance > 3) return -1;
  const entryWords = normalizedWords(entry.description);
  const transactionWords = normalizedWords(transaction.description);
  const sharedWords = [...entryWords].filter((word) => transactionWords.has(word)).length;
  return 100 - dateDistance * 15 + Math.min(sharedWords, 4) * 5;
}

export function parseStatementFile(name, source) {
  return /\.(ofx|qfx)$/i.test(name) ? parseOfx(source) : parseCsv(source);
}

export function statementImportPreview(entries, transactions, accountId) {
  return entries.map((entry) => {
    const match = transactions.filter((transaction) => transaction.accountId === accountId && !transaction.cardId && transaction.direction !== 'transfer')
      .map((transaction) => ({ transaction, score: matchScore(entry, transaction) }))
      .filter((candidate) => candidate.score >= 0)
      .sort((first, second) => second.score - first.score)[0]?.transaction || null;
    return { entry, match };
  });
}
