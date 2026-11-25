import { fields, row, validateRecord, relationshipIssues, sensitiveText, cents } from './model.js';

export const header = ['version', 'record_type', 'id', ...new Set(Object.values(fields).flat())];
const escapeSpreadsheet = /^[\s\uFEFF]*[=+\-@'\t\r\n]/;
const numeric = new Set(['amount', 'balance', 'statement_balance', 'credit_limit', 'minimum_payment', 'purchase_apr', 'promo_apr', 'lock_minutes']);

export function parseCSV(input, delimiter = ',') {
  const source = input.replace(/^\uFEFF/, '');
  const result = [];
  let record = [];
  let value = '';
  let quoted = false;
  let closed = false;
  let line = 1;
  let firstLine = 1;
  function cell() {
    record.push(value);
    if (record.length > 250) throw Error('The CSV has too many columns.');
    value = '';
    closed = false;
  }
  function finish() {
    cell();
    if (record.some(field => field.trim() !== '')) result.push({ line: firstLine, cells: record });
    if (result.length > 100001) throw Error('The CSV has too many rows.');
    record = [];
    firstLine = line + 1;
  }
  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (quoted) {
      if (char === '"' && source[i + 1] === '"') { value += '"'; i++; }
      else if (char === '"') { quoted = false; closed = true; }
      else {
        value += char;
        if (char === '\n' || (char === '\r' && source[i + 1] !== '\n')) line++;
      }
    } else if (char === delimiter) cell();
    else if (char === '\n' || char === '\r') {
      finish();
      if (char === '\r' && source[i + 1] === '\n') i++;
      line++;
    } else if (char === '"' && !value && !closed) quoted = true;
    else if (closed || char === '"') throw Error('Invalid quote on CSV line ' + line + '.');
    else value += char;
  }
  if (quoted) throw Error('The CSV has an unterminated quoted field.');
  if (record.length || value || closed) finish();
  return result;
}
export function detectDelimiter(raw) {
  let quoted = false;
  const counts = { ',': 0, ';': 0, '\t': 0 };
  for (const char of raw) {
    if (char === '"') quoted = !quoted;
    else if (!quoted && Object.hasOwn(counts, char)) counts[char]++;
    else if (!quoted && ['\r', '\n'].includes(char)) {
      if (Object.values(counts).some(Boolean)) break;
    }
  }
  return Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0];
}
const quote = value => /[",\r\n]/.test(value) ? '"' + value.replaceAll('"', '""') + '"' : value;
function protect(key, value) {
  return !numeric.has(key) && escapeSpreadsheet.test(value) ? "'" + value : value;
}
function unprotect(key, value) {
  return !numeric.has(key) && value.startsWith("'") && escapeSpreadsheet.test(value.slice(1)) ? value.slice(1) : value;
}
export function exportCSV(records) {
  const lines = [header.join(',')];
  for (const item of records) {
    if (Object.entries(item).some(([key, value]) => ['name', 'notes', 'owner', 'agency', 'case_ref', 'bank_ref'].includes(key)
      && sensitiveText(value))) throw Error('Remove apparent sensitive information before exporting.');
    lines.push(header.map(key => quote(protect(key, key === 'version' ? '1' : item[key] ?? ''))).join(','));
  }
  return lines.join('\r\n') + '\r\n';
}
function equal(existing, item) {
  return ['record_type', 'id', ...fields[item.record_type]].every(key => {
    const left = existing[key] ?? '';
    const right = item[key] ?? '';
    if (numeric.has(key) && left && right) return cents(left) === cents(right);
    return left === right;
  });
}
export function previewStandard(raw, state, allowUpdates = false) {
  const records = parseCSV(raw);
  const heading = records.shift();
  if (!heading || heading.cells.join(',') !== header.join(',')) throw Error('The file does not have the PocketQuill version 1 header.');
  const known = new Map(state.records.map(item => [item.id, item]));
  const ids = new Map();
  const entries = records.map(source => {
    const data = Object.fromEntries(header.map((key, i) => [key, unprotect(key, source.cells[i] ?? '')]));
    const item = row(data.record_type, {}, data.id);
    for (const key of header.slice(3)) if (data[key]) item[key] = data[key];
    const entry = { line: source.line, item, action: 'addition', reason: '' };
    const duplicate = ids.get(item.id);
    if (duplicate) { duplicate.action = 'rejected'; duplicate.reason = 'ID appears more than once in the file.'; }
    ids.set(item.id, entry);
    const existing = known.get(item.id);
    const invalid = source.cells.length !== header.length ? 'Wrong number of fields.'
      : data.version !== '1' ? 'Unsupported version.' : duplicate ? 'ID appears more than once in the file.'
      : validateRecord(item) || (existing && existing.record_type !== item.record_type ? 'ID belongs to a different record type.' : '');
    if (invalid) { entry.action = 'rejected'; entry.reason = invalid; }
    else if (existing && equal(existing, item)) entry.action = 'unchanged';
    else if (existing) {
      entry.action = 'update';
      entry.reason = 'This ID differs from the saved record.';
      entry.changed = fields[item.record_type].filter(key => (existing[key] ?? '') !== (item[key] ?? ''));
    }
    return entry;
  });
  const chosen = new Map(entries.filter(entry => entry.action === 'addition' || (allowUpdates && entry.action === 'update'))
    .map(entry => [entry.item.id, entry]));
  const result = new Map(known);
  for (const entry of chosen.values()) result.set(entry.item.id, entry.item);
  while (chosen.size) {
    const issues = relationshipIssues({ ...state, records: [...result.values()] });
    if (!issues.size) break;
    const failures = new Map();
    for (const [id, reason] of issues) {
      const item = result.get(id);
      const implicated = [id, item?.parent_id, item?.match_id, item?.active_layout, item?.category_id, item?.duplicate_of,
        known.get(id)?.match_id];
      const target = implicated.find(key => chosen.has(key));
      if (target) failures.set(target, reason);
    }
    for (const [id, reason] of failures) {
      const entry = chosen.get(id);
      entry.action = 'rejected';
      entry.reason = reason;
      chosen.delete(id);
      if (known.has(id)) result.set(id, known.get(id));
      else result.delete(id);
    }
    if (!failures.size) throw Error('The updates conflict with saved relationships.');
  }
  return { entries, count: chosen.size, next: { ...state, records: [...result.values()] } };
}
