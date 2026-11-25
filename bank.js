import { parseCSV, detectDelimiter } from './csv.js';
import { amountString, cents, isDate, of, row, sensitiveText } from './model.js';

const privateColumn = /\b(?:account|acct|card|routing|aba)\s*(?:number\b|no\b|#)|\b(?:iban|pin|cvv|cvc|passcode|password|api key|private key)\b/i;
export const canMapColumn = label => !privateColumn.test(label.replace(/[_-]/g, ' '));

export function loadBank(raw, delimiter = 'auto') {
  const separator = delimiter === 'auto' ? detectDelimiter(raw) : delimiter;
  const lines = parseCSV(raw, separator);
  if (lines.length < 2) throw Error('Choose a bank file with a header and at least one transaction.');
  const header = lines.shift().cells.map(value => value.trim());
  if (header.some(value => !value || sensitiveText(value)) || new Set(header).size !== header.length) throw Error('Each bank column needs a unique header without account details.');
  return { header, lines };
}
export function initialMapping(header) {
  const find = expression => header.find(name => expression.test(name.toLowerCase())) ?? '';
  const amount = find(/^(transaction )?amount$|net amount|^total$/);
  const debit = find(/debit|withdrawal|money out/);
  const credit = find(/credit|deposit|money in/);
  return {
    date: find(/posting date|posted date|transaction date|^date$/),
    name: find(/description|merchant|payee|details|memo/), amount, debit, credit,
    reference: find(/^(transaction id|reference id|fitid)$/),
    dateFormat: 'ymd', amountMode: !amount && (debit || credit) ? 'split' : 'signed',
    decimal: 'dot', sign: 'normal', delimiter: 'auto',
  };
}
export function bankDate(value, format) {
  const raw = value.trim();
  if (isDate(raw)) return raw;
  const parts = raw.split(/[/.-]/);
  if (parts.length !== 3 || parts.some(part => !/^\d+$/.test(part))) return '';
  const [a, b, c] = parts;
  const [year, month, day] = format === 'ymd' ? [a, b, c] : format === 'dmy' ? [c, b, a] : [c, a, b];
  if (year.length !== 4) return '';
  const date = [year, month.padStart(2, '0'), day.padStart(2, '0')].join('-');
  return isDate(date) ? date : '';
}
export function bankAmount(value, decimal) {
  let raw = value.trim().replace(/[\s\u00a0$€£₹]/g, '');
  if (/^\(.*\)$/.test(raw)) raw = '-' + raw.slice(1, -1);
  if (raw.endsWith('-')) raw = '-' + raw.slice(0, -1);
  if (raw.startsWith('+')) raw = raw.slice(1);
  if (decimal === 'comma') {
    if (!/^-?(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{1,2})?$/.test(raw)) return null;
    raw = raw.replaceAll('.', '').replace(',', '.');
  } else {
    if (!/^-?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(raw)) return null;
    raw = raw.replaceAll(',', '');
  }
  return cents(raw);
}
async function hash(value) {
  const bytes = new TextEncoder().encode(value);
  const result = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(result), part => part.toString(16).padStart(2, '0')).join('');
}
export async function previewBank(file, state, accountId, mapping) {
  const required = [mapping.date, mapping.name];
  if (mapping.amountMode === 'signed') required.push(mapping.amount);
  else required.push(...[mapping.debit, mapping.credit].filter(Boolean));
  const mapped = [...required, ...[mapping.reference].filter(Boolean)];
  if (!accountId || required.length < 3 || mapped.some(name => !file.header.includes(name) || !canMapColumn(name)) || new Set(mapped).size !== mapped.length) {
    throw Error('Select an account and distinct, valid columns for date, description, amount, and any reference.');
  }
  const indexes = new Map(file.header.map((label, index) => [label, index]));
  const parsed = file.lines.map(({ line, cells }) => {
    const read = key => (cells[indexes.get(mapping[key])] ?? '').trim();
    const name = read('name');
    const date = bankDate(read('date'), mapping.dateFormat);
    const reference = read('reference');
    let value = null;
    if (mapping.amountMode === 'split') {
      const debit = read('debit');
      const credit = read('credit');
      const d = debit ? bankAmount(debit, mapping.decimal) : 0;
      const c = credit ? bankAmount(credit, mapping.decimal) : 0;
      if ((debit || credit) && d !== null && c !== null && !(d && c)) value = Math.abs(c) - Math.abs(d);
    } else value = bankAmount(read('amount'), mapping.decimal);
    if (value !== null && mapping.sign === 'invert') value = -value;
    const reason = cells.length !== file.header.length ? 'Wrong number of columns.'
      : !date || value === null || !name ? 'Invalid date, amount, or description.'
      : sensitiveText(name) || sensitiveText(reference) ? 'Remove apparent sensitive details or unmap the reference.'
      : name.length > 500 || reference.length > 500 ? 'Description or reference is too long.'
      : '';
    return { line, name, date, value, reference, reason };
  });
  const accepted = parsed.filter(item => !item.reason);
  const canonical = item => JSON.stringify([item.date, item.name.toLowerCase().replace(/\s+/g, ' '), item.value]);
  const batch = await hash(JSON.stringify(accepted.map(item => [canonical(item), item.reference])));
  const saved = of(state, 'transaction').filter(item => item.parent_id === accountId);
  const references = new Map(saved.filter(item => item.bank_ref).map(item => [item.bank_ref, item]));
  const sources = new Set(saved.map(item => item.source_key));
  const fingerprints = new Map();
  const signatures = new Map();
  async function fingerprint(value) {
    if (!signatures.has(value)) signatures.set(value, hash(value));
    return signatures.get(value);
  }
  for (const item of saved) {
    const signature = item.fingerprint || await fingerprint(canonical({ date: item.date, name: item.name, value: cents(item.amount) }));
    if (!fingerprints.has(signature) && item.status !== 'dismissed') fingerprints.set(signature, item);
  }
  const entries = [];
  const additions = [];
  let occurrence = 0;
  for (const item of parsed) {
    if (item.reason) { entries.push({ ...item, action: 'rejected' }); continue; }
    const signature = await fingerprint(canonical(item));
    // Key each row by the normalized statement and position among valid rows.
    // Identical-looking rows of one statement retain distinct identities.
    const source_key = batch + '-' + occurrence++;
    const byReference = item.reference ? references.get(item.reference) : null;
    if (byReference || sources.has(source_key)) {
      const changed = byReference && (byReference.fingerprint && byReference.fingerprint !== signature);
      entries.push({ ...item, action: changed ? 'conflict' : 'skipped', reason: changed ? 'This bank ID already exists with different source data.' : 'Already imported. Saved edits are retained.' });
      continue;
    }
    const possible = fingerprints.get(signature);
    const transaction = row('transaction', {
      parent_id: accountId, date: item.date, name: item.name, amount: amountString(item.value), status: 'review',
      bank_ref: item.reference, source_key, fingerprint: signature,
      duplicate_of: possible && (!item.reference || !possible.bank_ref) ? possible.id : '',
    });
    if (item.reference) references.set(item.reference, transaction);
    sources.add(source_key);
    if (!possible) fingerprints.set(signature, transaction);
    additions.push(transaction);
    entries.push({ ...item, action: transaction.duplicate_of ? 'possible duplicate' : 'review', reason: transaction.duplicate_of ? 'Compare against the existing transaction in Review inbox.' : '' });
  }
  return { entries, additions };
}
