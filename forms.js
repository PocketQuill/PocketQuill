import { accountKinds, cents, certaintyLabels, get, money, of, panelNames, settings, statuses, today } from './model.js';
import { badge, button, description, dialog, dropdown, e, field, formatDate, note, pickRows } from './views.js';
import { canMapColumn } from './bank.js';

const required = 'required maxlength="240"';
const date = (label, key, value, needed = false) => field(label, key, value, 'type="date"' + (needed ? ' required' : ''));
const decimal = (label, key, value, needed = false) =>
  field(label, key, value, 'inputmode="decimal" placeholder="0.00" maxlength="17"' + (needed ? ' required' : ''));
const grid = (...content) => `<div class="form-grid">${content.join('')}</div>`;
export const line = (text, klass = '') => `<p class="${klass}">${e(text)}</p>`;
const fileInput = (label, accept) => `<label><span>${label}</span><input name="file" type="file" accept="${accept}" required></label>`;
const checkbox = (label, name, checked = false, needed = false) =>
  `<label class="check"><input type="checkbox" name="${name}"${checked ? ' checked' : ''}${needed ? ' required' : ''}><span>${e(label)}</span></label>`;
const nameOf = (state, id) => get(state, id)?.name ?? '';
export function accountForm(state, id) {
  const account = get(state, id);
  const card = of(state, 'card_details').find(item => item.parent_id === id);
  if (!account) return dialog('Add account',
    line('Use a nickname. Leave out account and card numbers.') +
    grid(field('Account nickname', 'name', '', required), dropdown('Account type', 'kind', accountKinds, 'checking'),
      decimal('Current balance (optional)', 'balance')) + line('For a credit card, enter a positive amount owed or a negative credit balance.'),
    'create-account', 'Add account');
  const metadata = account.kind === 'credit' ?
    grid(decimal('Current balance', 'balance', card?.balance), decimal('Statement balance', 'statement_balance', card?.statement_balance),
      decimal('Credit limit', 'credit_limit', card?.credit_limit), decimal('Purchase APR (%)', 'purchase_apr', card?.purchase_apr),
      decimal('Promotional APR (%)', 'promo_apr', card?.promo_apr), date('Promotion expiration', 'promo_expiration', card?.promo_expiration),
      decimal('Minimum payment', 'minimum_payment', card?.minimum_payment), date('Payment due date', 'due_date', card?.due_date)) :
    grid(decimal('Current balance', 'balance', account.balance));
  return dialog('Edit account', line(accountKinds[account.kind]) + field('Account nickname', 'name', account.name, required) + metadata +
    line('Leave unknown values blank. Enter 0 only when the value is zero.'), 'edit-account', 'Save account', id);
}
export function transactionForm(state, id) {
  const item = get(state, id);
  const accounts = pickRows(of(state, 'account'));
  const categories = pickRows(of(state, 'category'));
  if (!Object.keys(accounts).length) return dialog('Add transaction', line('Add an account first, then record activity against it.') +
    button('Add account', 'account', '', 'primary'));
  const matched = get(state, item?.match_id);
  const duplicate = get(state, item?.duplicate_of);
  const editable = !matched;
  const details = matched ? line('Matched to ' + matched.name + ' in ' + nameOf(state, matched.parent_id) + '.') +
    button('Unmatch both transactions', 'unmatch', id) : '';
  const dup = duplicate ? `<div class="warning"><strong>Possible duplicate</strong>
    <p>Compare with ${e(duplicate.name)} on ${e(formatDate(duplicate.date))} for ${e(money(state, cents(duplicate.amount)))}.</p>
    ${button('Dismiss as duplicate', 'discard-duplicate', id)}</div>` : '';
  const transactionFields = grid(
    editable ? dropdown('Account', 'parent_id', accounts, item?.parent_id, undefined, 'required') : '',
    editable ? date('Transaction date', 'date', item?.date ?? today(), true) : '',
    field('Description', 'name', item?.name, required), editable ? decimal('Amount', 'amount', item?.amount, true) : '',
    dropdown('Category', 'category_id', categories, item?.category_id, 'Uncategorized'));
  return dialog(item?.status === 'review' ? 'Review transaction' : item ? 'Edit transaction' : 'Add transaction',
    dup + details + transactionFields + (editable ? line('Use a negative amount for money out or a purchase, and a positive amount for money in or a card payment credit.') : '') +
    note('Notes (optional)', 'notes', item?.notes) +
    (item?.status === 'review' ? button('Find transfer or card payment', 'match', id) + ' ' +
    checkbox(duplicate ? 'Approve as a separate transaction' : 'Approve this transaction', 'approve', !duplicate) :
    item && editable ? button('Find transfer or card payment', 'match', id) : ''),
    'transaction', item?.status === 'review' ? 'Save review' : 'Save transaction', id);
}
export function matchForm(state, item, candidates) {
  if (!candidates.length) return dialog('Match a transfer or card payment',
    line('There are no unmatched transactions with the same amount and opposite sign on a different account.') +
    button('Back to transaction', 'transaction', item.id));
  const list = Object.fromEntries(candidates.map(other => [other.id, [
    formatDate(other.date), nameOf(state, other.parent_id), other.name, money(state, cents(other.amount)),
    other.duplicate_of ? 'Possible duplicate' : '',
  ].filter(Boolean).join(' · ')]));
  const hasDuplicates = item.duplicate_of || candidates.some(other => other.duplicate_of);
  return dialog('Match a transfer or card payment',
    line('Choose the other side of the same movement. Matching approves both rows and removes them from spending and cash flow.') +
    dropdown('Matching transaction', 'pair', list, '', 'Choose a transaction', 'required') +
    (hasDuplicates ? checkbox('If either selected row is a possible duplicate, I verified it is a separate entry in this match.', 'verify') : ''),
    'match', 'Match and approve', item.id);
}
export function debtForm(state, id, active) {
  const item = get(state, id);
  const existing = new Set(of(state, 'debt').filter(debt => debt.id !== item?.id).map(debt => debt.parent_id));
  return dialog(item ? 'Edit debt' : 'Add debt', grid(
    field('Original creditor', 'name', item?.name, required), field('Current owner (optional)', 'owner', item?.owner),
    field('Collecting agency (if different)', 'agency', item?.agency),
    dropdown('Original account (optional)', 'parent_id', pickRows(of(state, 'account').filter(account => !existing.has(account.id))), item?.parent_id, 'No linked account'),
    decimal('Balance', 'balance', item?.balance), dropdown('Balance certainty', 'certainty', certaintyLabels, item?.certainty ?? 'unverified'),
    dropdown('Status', 'status', statuses, item?.status ?? (active ? 'active_collection' : 'not_referred')),
    date('Last payment', 'last_payment', item?.last_payment), field('Case reference (optional)', 'case_ref', item?.case_ref),
    date('Deadline (optional)', 'deadline', item?.deadline)) +
    line('Link the original account when it already exists. A linked credit card is removed from dashboard credit-card totals to avoid counting the same debt twice.'),
    'debt', 'Save debt', item?.id);
}
export function debtDetail(state, item) {
  const notes = state.records.filter(record => ['call_note', 'legal_note'].includes(record.record_type) && record.parent_id === item.id)
    .sort((a, b) => b.date.localeCompare(a.date));
  return dialog(item.name, `<div class="actions">${badge(statuses[item.status], 'amber')} ${badge(certaintyLabels[item.certainty])}</div>` +
    description([['Current owner', item.owner || '—'], ['Collecting agency', item.agency || '—'], ['Recorded balance', money(state, cents(item.balance))],
      ['Original account', nameOf(state, item.parent_id) || '—'], ['Last payment', formatDate(item.last_payment)],
      ['Case reference', item.case_ref || '—'], ['Deadline', formatDate(item.deadline)]]) +
    `<div class="actions">${button('Edit debt', 'debt', item.id)}${button('Add call note', 'call-note', item.id)}${button('Add legal note', 'legal-note', item.id)}</div>
    <h3>Dated notes</h3>${notes.length ? `<ul class="note-list">${notes.map(entry => `<li><strong>${entry.record_type === 'call_note' ? 'Call' : 'Legal'}</strong>
      <time>${e(formatDate(entry.date))}</time><p>${e(entry.notes)}</p>${button('Edit note', 'edit-note', entry.id, 'text')}</li>`).join('')}</ul>` : line('No notes yet.') }`);
}
export function debtNoteForm(parent, type, item) {
  const title = type === 'call_note' ? 'call note' : 'legal note';
  return dialog((item ? 'Edit ' : 'Add ') + title, date('Note date', 'date', item?.date ?? today(), true) +
    note('Note', 'notes', item?.notes) + `<input type="hidden" name="parent_id" value="${e(parent)}"><input type="hidden" name="record_type" value="${type}">`,
    'debt-note', 'Save note', item?.id);
}
export function calendarForm(state, id) {
  const item = get(state, id);
  return dialog(item ? 'Edit calendar item' : 'Add calendar item', grid(field('Title', 'name', item?.name, required),
    date('Date', 'date', item?.date ?? today(), true), decimal('Amount (optional)', 'amount', item?.amount)) +
    note('Notes (optional)', 'notes', item?.notes), 'calendar-item', 'Save date', id);
}
export function preferencesForm(state, currencies) {
  const current = settings(state);
  return dialog('Vault preferences', grid(dropdown('Display currency', 'currency', Object.fromEntries(currencies.map(code => [code, code])), current.currency),
    field('Inactivity lock (minutes)', 'lock_minutes', current.lock_minutes, 'type="number" min="1" max="60" required')) +
    line('Currency changes formatting across this vault. Amounts are kept in one currency and are not converted.'), 'preferences');
}
export function categoriesForm(state, id) {
  const item = get(state, id);
  return dialog(item ? 'Edit category' : 'Manage categories', field(item ? 'Category name' : 'New category name', 'name', item?.name, required) +
    (item ? '' : `<ul class="simple-list">${of(state, 'category').map(category => `<li><span>${e(category.name)}</span>${button('Edit', 'categories', category.id, 'text')}</li>`).join('')}</ul>`),
    'categories', item ? 'Rename category' : 'Add category', id);
}
export function layoutForm(state) {
  const item = get(state, settings(state).active_layout);
  const order = JSON.parse(item.config);
  const positions = { 1: 'First', 2: 'Second', 3: 'Third', 4: 'Fourth' };
  return dialog('Customize dashboard', field('Layout name', 'name', item.name, required) +
    order.map(({ key, mode }, i) => `<fieldset><legend>${e(panelNames[key])}</legend>${grid(
      dropdown('Position', 'position-' + key, positions, String(i + 1)),
      dropdown('Display', 'mode-' + key, { chart: 'Chart', summary: 'Summary' }, mode))}</fieldset>`).join('') +
    checkbox('Save as a new layout and keep the original', 'copy'), 'layout', 'Save layout', item.id);
}
export function switchLayout(state) {
  return dialog('Switch dashboard layout', dropdown('Saved layout', 'active_layout',
    pickRows(of(state, 'dashboard_layout')), settings(state).active_layout, undefined, 'required'), 'switch-layout', 'Switch layout');
}
export function restoreForm(hasVault) {
  return dialog('Restore encrypted backup', line('Choose a PocketQuill backup and enter the passphrase used when it was made. You will use that same passphrase to open the restored vault.') +
    (hasVault ? line('Restoring replaces this browser’s vault. Download an encrypted backup of the current vault first if you need to keep it.', 'warning') : '') +
    fileInput('Encrypted backup file', '.ledger-vault,application/json') +
    '<label><span>Backup passphrase</span><input type="password" name="password" autocomplete="off" required></label>' +
    (hasVault ? checkbox('I understand this replaces the current local vault.', 'replace', false, true) : ''),
    'restore', 'Restore vault');
}
export const exportForm = () => dialog('Export plaintext CSV',
  line('This download contains readable financial records and notes. Anyone with the file can read it. Use an encrypted backup for safekeeping or for moving between devices.', 'warning') +
  checkbox('I understand this export is readable.', 'accept', false, true), 'export-csv', 'Download CSV');
export function standardFileForm() {
  return dialog('Import PocketQuill CSV', line('Choose a version 1 app CSV. You’ll see a preview before any changes are saved.') +
    fileInput('App CSV file', '.csv,text/csv'), 'standard-file', 'Preview file');
}
const actionTones = { rejected: 'amber', conflict: 'amber', update: 'amber', addition: 'mint', 'possible duplicate': 'amber', review: 'mint' };
function previewTable(entries, renderRow, page) {
  const limit = 100;
  const start = page * limit;
  const end = Math.min(start + limit, entries.length);
  const controls = entries.length > limit ? `<div class="actions">
    ${start ? button('Previous rows', 'preview-page', String(page - 1)) : ''}
    ${line('Rows ' + (start + 1) + '–' + end + ' of ' + entries.length)}
    ${end < entries.length ? button('Next rows', 'preview-page', String(page + 1)) : ''}</div>` : '';
  return `${controls}<div class="table-scroll preview-table" tabindex="0" aria-label="Import preview rows"><table><caption class="sr-only">Import preview</caption><thead><tr><th>Line</th><th>Record</th><th>Result</th></tr></thead><tbody>
  ${entries.slice(start, end).map(entry => `<tr><td>${entry.line}</td><td>${renderRow(entry)}</td><td>${badge(entry.action, actionTones[entry.action] || '')}${entry.reason ? `<small>${e(entry.reason)}</small>` : ''}</td></tr>`).join('')}</tbody></table></div>`;
}
function counts(entries, actions) {
  return actions.map(action => entries.filter(item => item.action === action).length + ' ' + action).join(' · ');
}
export function standardPreview(preview, allowUpdates, page = 0) {
  const body = line(counts(preview.entries, ['addition', 'update', 'unchanged', 'rejected'])) +
    (allowUpdates ? line('Updates replace fields for matching IDs. Blank optional fields clear their old values.', 'warning') : line('Updates are conflicts until you choose to include them. Records omitted from the file are kept.')) +
    checkbox('Include updates to existing IDs', 'apply_updates', allowUpdates) +
    previewTable(preview.entries, ({ item, changed }) => `<strong>${e(item.name || item.record_type || 'Unknown')}</strong><small>${e(item.id)}${changed?.length ? ' · Changed: ' + e(changed.join(', ')) : ''}</small>`, page);
  return dialog('Preview app CSV', body + (preview.count ? '' : line('There are no selected valid changes to save.')), 'standard-commit', preview.count ? 'Save ' + preview.count + ' changes' : 'Close preview');
}
export function bankFileForm(state, template) {
  const accounts = of(state, 'account');
  if (!accounts.length) return dialog('Import bank CSV', line('Add an account before importing a statement.') +
    button('Add account', 'account', '', 'primary'));
  return dialog(template ? 'Use ' + template.name : 'Import bank CSV', line('Choose the statement file. Map only transaction fields and never map credentials or bank account numbers.') +
    dropdown('Account', 'parent_id', pickRows(accounts), template?.parent_id, undefined, 'required') +
    fileInput('Bank CSV file', '.csv,.tsv,.txt,text/csv,text/tab-separated-values,text/plain') +
    dropdown('Delimiter', 'delimiter', { auto: 'Detect automatically', ',': 'Comma', ';': 'Semicolon', '\t': 'Tab' }, template ? JSON.parse(template.config).delimiter : 'auto') +
    `<input type="hidden" name="template" value="${e(template?.id)}">`, 'bank-file', 'Map fields');
}
export function bankMappingForm(state, file, accountId, map, template) {
  const columns = Object.fromEntries(file.header.filter(canMapColumn).map(value => [value, value]));
  const rows = line(file.lines.length + ' statement rows for ' + nameOf(state, accountId) + '.') + grid(
    dropdown('Date column', 'date', columns, map.date, 'Choose column', 'required'),
    dropdown('Description column', 'name', columns, map.name, 'Choose column', 'required'),
    dropdown('Date format', 'dateFormat', { ymd: 'YYYY-MM-DD', mdy: 'MM/DD/YYYY', dmy: 'DD/MM/YYYY' }, map.dateFormat),
    dropdown('Amount format', 'amountMode', { signed: 'Single amount', split: 'Separate debit and credit' }, map.amountMode),
    dropdown('Amount column', 'amount', columns, map.amount, 'None'),
    dropdown('Stable transaction ID column', 'reference', columns, map.reference, 'None (compare possible duplicates)'),
    dropdown('Debit column', 'debit', columns, map.debit, 'None'),
    dropdown('Credit column', 'credit', columns, map.credit, 'None'),
    dropdown('Decimal separator', 'decimal', { dot: 'Period (1,234.56)', comma: 'Comma (1.234,56)' }, map.decimal),
    dropdown('Amount signs', 'sign', { normal: 'Keep signs / debit is money out', invert: 'Reverse signs' }, map.sign),
    field('Save bank template as (optional)', 'templateName', template?.name, 'maxlength="120"'));
  return dialog('Map bank columns', rows + line('Leave unused amount columns unselected. Use a stable transaction ID only if your bank provides the same ID in overlapping statements.'),
    'bank-mapping', 'Preview transactions');
}
export function bankPreview(state, preview, templateName, page = 0) {
  const body = line(counts(preview.entries, ['review', 'possible duplicate', 'skipped', 'conflict', 'rejected'])) +
    (templateName ? line('The mapping will be saved as ' + templateName + '.') : '') +
    previewTable(preview.entries, item => `<strong>${e(item.name || 'Invalid row')}</strong><small>${e(formatDate(item.date))} · ${e(money(state, item.value))}</small>`, page) +
    button('Edit mapping', 'bank-back');
  return dialog('Preview bank import', body, 'bank-commit',
    preview.additions.length ? 'Send to review inbox' : templateName ? 'Save template' : 'Close preview');
}
