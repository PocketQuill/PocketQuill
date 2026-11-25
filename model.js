export const statuses = {
  active_collection: 'Active collection', delinquent: 'Delinquent', charged_off: 'Charged off',
  not_referred: 'Not referred', not_pursued: 'Not actively pursued', paid_off: 'Paid off', historical: 'Historical',
};
export const panelNames = {
  cash: 'Cash & upcoming bills', spending: 'Spending & cash flow',
  cards: 'Credit cards & utilization', debt: 'Debt & collections',
};
export const defaultPanels = Object.keys(panelNames).map(key => ({ key, mode: key === 'spending' ? 'chart' : 'summary' }));
export const fields = {
  settings: ['currency', 'lock_minutes', 'active_layout'],
  account: ['name', 'kind', 'balance', 'updated_at'],
  card_details: ['parent_id', 'balance', 'statement_balance', 'credit_limit', 'purchase_apr', 'promo_apr',
    'promo_expiration', 'minimum_payment', 'due_date', 'updated_at'],
  transaction: ['parent_id', 'date', 'name', 'amount', 'category_id', 'status', 'match_id', 'notes',
    'bank_ref', 'source_key', 'fingerprint', 'duplicate_of'],
  category: ['name'],
  debt: ['parent_id', 'name', 'owner', 'agency', 'balance', 'status', 'certainty', 'last_payment',
    'case_ref', 'deadline'],
  call_note: ['parent_id', 'date', 'notes'],
  legal_note: ['parent_id', 'date', 'notes'],
  calendar_item: ['name', 'date', 'amount', 'notes'],
  dashboard_layout: ['name', 'config'],
  bank_mapping: ['parent_id', 'name', 'config'],
};
const required = {
  settings: ['currency', 'lock_minutes', 'active_layout'],
  account: ['name', 'kind'],
  card_details: ['parent_id', 'updated_at'],
  transaction: ['parent_id', 'date', 'name', 'amount', 'status'],
  category: ['name'],
  debt: ['name', 'status', 'certainty'],
  call_note: ['parent_id', 'date', 'notes'],
  legal_note: ['parent_id', 'date', 'notes'],
  calendar_item: ['name', 'date'],
  dashboard_layout: ['name', 'config'],
  bank_mapping: ['parent_id', 'name', 'config'],
};
export const currencies = ['USD', 'CAD', 'EUR', 'GBP', 'AUD', 'NZD', 'CHF', 'SGD', 'MXN', 'BRL', 'INR'];
export const accountKinds = { checking: 'Checking', savings: 'Savings', cash: 'Cash', credit: 'Credit card', other: 'Other' };
export const certaintyLabels = { confirmed: 'Confirmed', disputed: 'Disputed', unverified: 'Unverified' };
export const safeId = /^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/;
export const uid = () => crypto.randomUUID();
export function today(date = new Date()) {
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
}
export const of = (state, type) => state.records.filter(row => row.record_type === type);
export const get = (state, id) => state.records.find(row => row.id === id);
export const settings = state => get(state, 'settings');
export const row = (type, data, id = uid()) => ({ record_type: type, id, ...data });
export function blankState() {
  return { schema: 1, records: [
    row('settings', { currency: 'USD', lock_minutes: '10', active_layout: 'standard-layout' }, 'settings'),
    row('dashboard_layout', { name: 'Overview', config: JSON.stringify(defaultPanels) }, 'standard-layout'),
    ...['Groceries', 'Dining', 'Transport', 'Housing', 'Utilities', 'Shopping', 'Health', 'Income', 'Other']
      .map(name => row('category', { name }, 'category-' + name.toLowerCase())),
  ] };
}
export function put(state, ...rows) {
  const merged = new Map(state.records.map(item => [item.id, item]));
  for (const item of rows) merged.set(item.id, item);
  return { ...state, records: [...merged.values()] };
}
export const isDate = value => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === value;
};
export function cents(value) {
  if (!/^-?\d{1,12}(?:\.\d{1,2})?$/.test(value ?? '')) return null;
  const [integer, fraction = ''] = value.replace(/^-/, '').split('.');
  return (value.startsWith('-') ? -1 : 1) * (Number(integer) * 100 + Number(fraction.padEnd(2, '0')));
}
export function amountString(value) {
  return (value / 100).toFixed(2);
}
export function money(state, value) {
  if (value === null || value === undefined) return '—';
  return new Intl.NumberFormat(undefined, { style: 'currency', currency: settings(state).currency }).format(value / 100);
}
export function sensitiveText(value) {
  const text = String(value ?? '');
  return /\b(?:password|passcode|pin|cvv|cvc|routing number|account number|card number|api key|private key)\s*[:=]\s*(?![\s*•xX-])[^\s,;]+/i.test(text)
    || /\b(?:\d[ .-]?){12,}\d\b/.test(text);
}
const dateFields = ['date', 'updated_at', 'promo_expiration', 'due_date', 'last_payment', 'deadline'];
const moneyFields = ['balance', 'statement_balance', 'credit_limit', 'minimum_payment', 'amount'];
const nonnegative = ['credit_limit', 'minimum_payment'];
function validateConfig(item) {
  let config;
  try { config = JSON.parse(item.config); } catch { return 'Configuration must be valid JSON.'; }
  if (item.record_type === 'dashboard_layout') {
    if (!Array.isArray(config) || config.length !== 4 || config.some(p => !p || !Object.hasOwn(panelNames, p.key)
      || !['chart', 'summary'].includes(p.mode) || Object.keys(p).length !== 2)
      || new Set(config.map(p => p.key)).size !== 4) return 'Include each of the four panels once with a chart or summary mode.';
  } else {
    const names = ['date', 'name', 'amount', 'debit', 'credit', 'reference'];
    const options = ['dateFormat', 'amountMode', 'decimal', 'sign', 'delimiter'];
    if (!config || Array.isArray(config) || typeof config !== 'object'
      || Object.keys(config).some(key => ![...names, ...options].includes(key))
      || names.some(key => typeof config[key] !== 'string' || config[key].length > 260 || sensitiveText(config[key]))
      || !config.date || !config.name
      || !['ymd', 'mdy', 'dmy'].includes(config.dateFormat)
      || !['signed', 'split'].includes(config.amountMode)
      || !['dot', 'comma'].includes(config.decimal) || !['normal', 'invert'].includes(config.sign)
      || ![',', ';', '\t', 'auto'].includes(config.delimiter)
      || (config.amountMode === 'signed' ? !config.amount : !config.debit && !config.credit)) return 'Invalid bank mapping configuration.';
  }
  return '';
}
export function validateRecord(item) {
  const type = item.record_type;
  if (!Object.hasOwn(fields, type)) return 'Unknown record type.';
  if (!safeId.test(item.id ?? '')) return 'Use a stable ID of up to 80 letters, digits, underscores, or hyphens.';
  if ((type === 'settings') !== (item.id === 'settings')) return 'The settings record must use the ID settings.';
  for (const key of required[type]) if (typeof item[key] !== 'string' || !item[key].trim()) return 'Missing ' + key + '.';
  for (const [key, value] of Object.entries(item)) {
    if (key === 'id' || key === 'record_type') continue;
    if (!fields[type].includes(key)) return 'Column ' + key + ' does not apply to ' + type + '.';
    if (typeof value !== 'string' || value.length > (['notes', 'config'].includes(key) ? 12000 : 500)) return 'Invalid or too long ' + key + '.';
    if (!value) continue;
    if (dateFields.includes(key) && !isDate(value)) return 'Use a valid YYYY-MM-DD for ' + key + '.';
    if (moneyFields.includes(key) && cents(value) === null) return 'Use decimal money with up to two decimal places for ' + key + '.';
    if (nonnegative.includes(key) && cents(value) < 0) return key + ' must be zero or positive.';
    if (['purchase_apr', 'promo_apr'].includes(key) && (cents(value) === null || Number(value) < 0 || Number(value) > 1000)) return 'Enter APR as 0 to 1000 percentage points.';
    if (['parent_id', 'category_id', 'active_layout', 'match_id', 'duplicate_of'].includes(key) && !safeId.test(value)) return 'Invalid reference in ' + key + '.';
    if (['name', 'notes', 'owner', 'agency', 'case_ref', 'bank_ref'].includes(key) && sensitiveText(value)) return 'Remove apparent sensitive credentials or full account/card numbers from ' + key + '.';
    if (key === 'source_key' && !/^[a-f0-9]{64}-\d{1,6}$/.test(value)) return 'Invalid bank import source key.';
    if (key === 'fingerprint' && !/^[a-f0-9]{64}$/.test(value)) return 'Invalid bank import fingerprint.';
  }
  if (type === 'settings' && (!currencies.includes(item.currency) || !/^(?:[1-9]|[1-5][0-9]|60)$/.test(item.lock_minutes))) return 'Choose a supported currency and a lock delay from 1 to 60 minutes.';
  if (type === 'account' && !Object.hasOwn(accountKinds, item.kind)) return 'Invalid account kind.';
  if (type === 'debt' && (!Object.hasOwn(statuses, item.status) || !Object.hasOwn(certaintyLabels, item.certainty) || cents(item.balance) < 0)) return 'Invalid debt status, certainty, or balance.';
  if (type === 'transaction' && !['review', 'approved', 'dismissed'].includes(item.status)) return 'Invalid transaction status.';
  return fields[type].includes('config') ? validateConfig(item) : '';
}
export function relationshipIssues(state) {
  const issues = new Map();
  const byId = new Map(state.records.map(item => [item.id, item]));
  const cardByAccount = new Map();
  const debtByAccount = new Map();
  const identities = new Map();
  function unique(index, key, item, message) {
    if (!key) return;
    const previous = index.get(key);
    if (previous) { issues.set(previous.id, message); issues.set(item.id, message); }
    else index.set(key, item);
  }
  for (const item of state.records) {
    if (item.record_type === 'settings' && byId.get(item.active_layout)?.record_type !== 'dashboard_layout') issues.set(item.id, 'Choose an existing dashboard layout.');
    if (item.parent_id) {
      const parent = byId.get(item.parent_id);
      const isNote = ['call_note', 'legal_note'].includes(item.record_type);
      if (parent?.record_type !== (isNote ? 'debt' : 'account')) issues.set(item.id, 'The parent record is missing or has the wrong type.');
      if (item.record_type === 'card_details' && parent?.kind !== 'credit') issues.set(item.id, 'Card details require a credit-card account.');
    }
    if (item.record_type === 'card_details') unique(cardByAccount, item.parent_id, item, 'Each account can have only one card details record.');
    if (item.record_type === 'debt') unique(debtByAccount, item.parent_id, item, 'Each original account can be linked to only one debt.');
    if (item.record_type !== 'transaction') continue;
    unique(identities, item.bank_ref ? item.parent_id + ':ref:' + item.bank_ref : '', item, 'This bank reference already exists for the account.');
    unique(identities, item.source_key ? item.parent_id + ':source:' + item.source_key : '', item, 'This imported row already exists for the account.');
    if (item.category_id && byId.get(item.category_id)?.record_type !== 'category') issues.set(item.id, 'The category is missing.');
    if (item.duplicate_of && (item.duplicate_of === item.id || byId.get(item.duplicate_of)?.record_type !== 'transaction')) issues.set(item.id, 'The duplicate reference must point to another transaction.');
    if (item.match_id) {
      const other = byId.get(item.match_id);
      if (!canMatch(item, other) || other.match_id !== item.id || item.status !== 'approved' || other.status !== 'approved')
        issues.set(item.id, 'A match requires two approved, opposing transactions on different accounts.');
    }
  }
  return issues;
}
export function assertState(state) {
  if (state?.schema !== 1 || !Array.isArray(state.records) || !state.records.length || state.records.length > 100000) throw Error('Unsupported vault data.');
  const ids = new Set();
  for (const item of state.records) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) throw Error('Invalid vault record.');
    const error = validateRecord(item);
    if (error || ids.has(item.id)) throw Error(error || 'Duplicate record ID.');
    ids.add(item.id);
  }
  if (!ids.has('settings')) throw Error('The vault is missing settings.');
  const issues = relationshipIssues(state);
  if (issues.size) throw Error(issues.values().next().value);
  return state;
}
export function canMatch(a, b) {
  return b?.record_type === 'transaction' && a.status !== 'dismissed' && b.status !== 'dismissed' && a.id !== b.id && a.parent_id !== b.parent_id &&
    cents(a.amount) !== 0 && cents(a.amount) === -cents(b.amount);
}
export function applyMatch(state, a, b) {
  if (!canMatch(a, b) || a.match_id || b.match_id) throw Error('Choose two unmatched, equal and opposite transactions on different accounts.');
  return put(state, { ...a, status: 'approved', match_id: b.id, duplicate_of: '' },
    { ...b, status: 'approved', match_id: a.id, duplicate_of: '' });
}
export function unmatch(state, item) {
  const other = get(state, item.match_id);
  if (!other) return state;
  return put(state, { ...item, match_id: '', status: 'review' }, { ...other, match_id: '', status: 'review' });
}
export function matchCandidates(state, item) {
  return of(state, 'transaction').filter(other => !other.match_id && canMatch(item, other))
    .sort((a, b) => Math.abs(Date.parse(a.date) - Date.parse(item.date)) - Math.abs(Date.parse(b.date) - Date.parse(item.date)));
}
export function calendarEvents(state) {
  const result = of(state, 'calendar_item').map(item => ({ ...item, eventKind: 'Calendar item' }));
  for (const item of of(state, 'card_details')) {
    const account = get(state, item.parent_id);
    if (item.due_date) result.push({ id: item.id, name: account.name + ' payment', date: item.due_date, amount: item.minimum_payment, eventKind: 'Card payment' });
    if (item.promo_expiration) result.push({ id: item.id, name: account.name + ' promo ends', date: item.promo_expiration, eventKind: 'Promo expiration' });
  }
  for (const item of of(state, 'debt')) if (item.deadline && item.status !== 'paid_off')
    result.push({ id: item.id, name: item.name + ' deadline', date: item.deadline, eventKind: 'Debt deadline' });
  return result.sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name));
}
export function totals(state, date = today()) {
  const cashRows = of(state, 'account').filter(item => ['checking', 'savings', 'cash'].includes(item.kind)).map(item => cents(item.balance)).filter(value => value !== null);
  const allDebts = of(state, 'debt');
  const debts = allDebts.filter(item => item.status !== 'paid_off');
  const debtRows = debts.filter(item => item.certainty === 'confirmed').map(item => cents(item.balance));
  const uncertainRows = debts.filter(item => item.certainty !== 'confirmed').map(item => cents(item.balance));
  const linked = new Set(allDebts.map(item => item.parent_id).filter(Boolean));
  const cards = of(state, 'card_details').filter(item => !linked.has(item.parent_id));
  const utilizationRows = cards.filter(item => cents(item.credit_limit) > 0 && cents(item.balance) !== null);
  const limits = utilizationRows.reduce((sum, item) => sum + cents(item.credit_limit), 0);
  const utilizationBalance = utilizationRows.reduce((sum, item) => sum + Math.max(0, cents(item.balance)), 0);
  const cardRows = cards.map(item => cents(item.balance)).filter(value => value !== null);
  let income = 0;
  let spending = 0;
  for (const item of of(state, 'transaction')) {
    if (item.status !== 'approved' || item.match_id || !item.date.startsWith(date.slice(0, 7))) continue;
    const value = cents(item.amount);
    if (value < 0) spending -= value;
    else income += value;
  }
  const sumKnown = values => values.some(value => value !== null) ? values.reduce((sum, value) => sum + (value ?? 0), 0) : null;
  return {
    cash: sumKnown(cashRows), debt: allDebts.length && !debts.length ? 0 : sumKnown(debtRows), uncertain: sumKnown(uncertainRows),
    outstanding: debts.length, collections: debts.filter(item => item.status === 'active_collection').length,
    cardBalance: sumKnown(cardRows), utilization: limits ? utilizationBalance / limits : null,
    income, spending, net: income - spending,
  };
}
