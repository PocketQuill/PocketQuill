import {
  amountString, blankState, cents, currencies, defaultPanels, get, matchCandidates, of, put, row, settings, today,
  applyMatch, unmatch,
} from './model.js';
import { createVault, readVault, writeVault, openVault, encrypt, parseBackup, maxBackupBytes } from './vault.js';
import { exportCSV, previewStandard } from './csv.js';
import { initialMapping, loadBank, previewBank } from './bank.js';
import { accounts, button, calendar, dashboard, dataPage, debts, dialog, e, locked, shell, transactions } from './views.js';
import * as forms from './forms.js';

const root = document.getElementById('app');
const notice = document.getElementById('notice');
const CSV_LIMIT = 24 * 1024 * 1024;
let current = null;
let state = null;
let key = null;
let page = 'dashboard';
let month = today().slice(0, 7);
let filters = {};
let bankFlow = null;
let standardFlow = null;
let generation = 0;
let pending = false;
let activity = Date.now();
let activityTimer;
let noticeTimer;
let registration;
let offlineReady = false;
let updating = false;
let bootError = '';

function announce(message) {
  clearTimeout(noticeTimer);
  notice.textContent = message;
  notice.classList.toggle('shown', Boolean(message));
  if (message) noticeTimer = setTimeout(() => announce(''), 4800);
}
function statusLine() {
  return `<span class="app-status" data-app-status><span class="privacy-dot${offlineReady ? '' : ' inactive'}"></span>${!navigator.onLine ? 'Offline' : offlineReady ? 'Ready offline' : 'On this device'}</span>
    ${registration?.waiting ? button('Apply update', 'apply-update', '', 'text') : ''}`;
}
function statusOnly() {
  const tools = root.querySelector('.top-tools');
  if (tools) tools.innerHTML = statusLine() + button('Lock vault', 'lock');
  const welcome = root.querySelector('.welcome-actions');
  if (welcome) welcome.innerHTML = button('Restore encrypted backup', 'restore', '', 'text') + statusLine();
}
function render(focusMain = false) {
  bankFlow = null;
  standardFlow = null;
  if (bootError) {
    root.innerHTML = `<main id="content" class="boot"><h1>PocketQuill</h1><p>${e(bootError)}</p></main>`;
    return;
  }
  const hadState = Boolean(state);
  if (!state) root.innerHTML = locked(Boolean(current), statusLine());
  else {
    const view = {
      dashboard: () => dashboard(state),
      transactions: () => transactions(state, false, filters),
      review: () => transactions(state, true, { limit: filters.reviewLimit }),
      accounts: () => accounts(state),
      collections: () => debts(state, true), debts: () => debts(state, false),
      calendar: () => calendar(state, month), data: () => dataPage(state),
    }[page];
    root.innerHTML = shell(state, page, statusLine(), view());
  }
  const panel = root.querySelector('#dialog');
  panel.addEventListener('cancel', event => { if (pending) event.preventDefault(); });
  panel.addEventListener('close', () => {
    if (panel.open || !panel.isConnected) return;
    panel.replaceChildren();
    bankFlow = null;
    standardFlow = null;
  });
  if (focusMain && hadState) document.getElementById('content').focus({ preventScroll: true });
}
function show(markup, label) {
  const panel = root.querySelector('#dialog');
  panel.innerHTML = markup;
  if (!panel.open) panel.showModal();
  const handle = panel.querySelector(label || 'input:not([type=hidden]), select, textarea, #dialog-title');
  if (handle?.id === 'dialog-title') handle.tabIndex = -1;
  handle?.focus({ preventScroll: true });
}
function navigate(target) {
  page = target;
  render(true);
  window.scrollTo(0, 0);
}
function lock(message = '') {
  generation++;
  state = null;
  key = null;
  bankFlow = null;
  standardFlow = null;
  filters = {};
  page = 'dashboard';
  month = today().slice(0, 7);
  clearTimeout(activityTimer);
  render();
  announce(message);
}
function inactivity() {
  if (!state) return;
  const left = Number(settings(state).lock_minutes) * 60000 - (Date.now() - activity);
  clearTimeout(activityTimer);
  if (left <= 0) lock('Vault locked after inactivity.');
  else activityTimer = setTimeout(inactivity, left);
}
function touch(event) {
  if (!state || (event && !event.isTrusted)) return;
  const previous = state;
  inactivity();
  if (previous !== state) return;
  activity = Date.now();
  inactivity();
}
for (const event of ['pointerdown', 'keydown', 'input']) document.addEventListener(event, touch, { capture: true, passive: true });
document.addEventListener('visibilitychange', inactivity);
window.addEventListener('pageshow', inactivity);
window.addEventListener('pagehide', () => { if (state) lock(); });
window.addEventListener('online', statusOnly);
window.addEventListener('offline', statusOnly);

async function save(next) {
  if (!state || !key) throw Error('Unlock the vault to continue.');
  const at = generation;
  const revision = current.iv;
  const wrapped = await encrypt(next, key, current.kdf.salt);
  if (at !== generation) return false;
  await writeVault(wrapped, revision);
  if (at !== generation) return false;
  current = wrapped;
  state = next;
  touch();
  return true;
}
function download(name, body, type) {
  const url = URL.createObjectURL(new Blob([body], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
function backup() {
  download('pocketquill-' + today() + '.ledger-vault', JSON.stringify(current), 'application/json');
  announce('Encrypted backup downloaded.');
}
const text = (data, name) => String(data.get(name) ?? '').trim();
const getFields = (data, names) => Object.fromEntries(names.map(name => [name, text(data, name)]));
function moneyFields(data, names) {
  return Object.fromEntries(names.map(name => {
    const value = text(data, name);
    if (!value) return [name, ''];
    const parsed = cents(value);
    if (parsed === null) throw Error('Use decimal amounts with up to two decimal places.');
    return [name, amountString(parsed)];
  }));
}
async function readFile(data, max) {
  const file = data.get('file');
  if (!(file instanceof File) || !file.size) throw Error('Choose a file.');
  if (file.size > max) throw Error('The file is too large for this version.');
  return file.text();
}
function formError(form, message) {
  const slot = form.querySelector('.form-error');
  if (!slot || !form.isConnected) { announce(message); return; }
  slot.hidden = false;
  slot.textContent = message;
  slot.tabIndex = -1;
  slot.focus();
}
const actions = {
  navigate,
  lock: () => lock('Vault locked.'),
  close: () => root.querySelector('#dialog').close(),
  account: id => show(forms.accountForm(state, id)),
  transaction: id => show(forms.transactionForm(state, id)),
  match: id => {
    const item = get(state, id);
    show(forms.matchForm(state, item, matchCandidates(state, item)));
  },
  unmatch: id => show(dialog('Unmatch transactions', forms.line('Both transactions will return to the review inbox.'), 'unmatch', 'Return to review', id)),
  'discard-duplicate': id => show(dialog('Dismiss duplicate', forms.line('This row stays out of spending and will be recognized when you import this statement again.'), 'discard-duplicate', 'Dismiss duplicate', id)),
  'show-more': () => {
    const field = page === 'review' ? 'reviewLimit' : 'limit';
    filters[field] = (filters[field] ?? 100) + 100;
    render(true);
  },
  debt: id => show(forms.debtForm(state, id, page === 'collections')),
  'debt-detail': id => show(forms.debtDetail(state, get(state, id))),
  'call-note': id => show(forms.debtNoteForm(id, 'call_note')),
  'legal-note': id => show(forms.debtNoteForm(id, 'legal_note')),
  'edit-note': id => {
    const item = get(state, id);
    show(forms.debtNoteForm(item.parent_id, item.record_type, item));
  },
  'calendar-item': id => show(forms.calendarForm(state, id)),
  'calendar-shift': delta => {
    const [year, number] = month.split('-').map(Number);
    month = (delta === '0' ? today() : today(new Date(year, number - 1 + Number(delta), 1))).slice(0, 7);
    render(true);
  },
  preferences: () => show(forms.preferencesForm(state, currencies)),
  categories: id => show(forms.categoriesForm(state, id)),
  layout: () => show(forms.layoutForm(state)),
  'switch-layout': () => show(forms.switchLayout(state)),
  restore: () => show(forms.restoreForm(Boolean(current))),
  backup,
  'export-csv': () => show(forms.exportForm()),
  'standard-import': () => show(forms.standardFileForm()),
  'bank-import': id => show(forms.bankFileForm(state, get(state, id))),
  'bank-back': () => {
    if (!bankFlow) return;
    show(forms.bankMappingForm(state, bankFlow.file, bankFlow.account, bankFlow.mapping,
      { ...bankFlow.template, name: bankFlow.templateName }));
  },
  'preview-page': index => {
    const pageIndex = Number(index);
    if (standardFlow?.preview) {
      standardFlow.page = pageIndex;
      show(forms.standardPreview(standardFlow.preview, standardFlow.apply, pageIndex), '.preview-table');
    } else if (bankFlow?.preview) {
      show(forms.bankPreview(state, bankFlow.preview, bankFlow.templateName, pageIndex), '.preview-table');
    }
  },
  'apply-update': () => {
    if (!registration?.waiting) return;
    updating = true;
    lock();
    registration.waiting.postMessage('ACTIVATE_UPDATE');
  },
};
root.addEventListener('click', event => {
  const action = event.target.closest('button[data-action]');
  if (!action || (pending && action.dataset.action !== 'lock')) return;
  try { actions[action.dataset.action]?.(action.dataset.id ?? ''); }
  catch (error) { announce(error.message); }
});
root.addEventListener('change', event => {
  if (event.target.name !== 'apply_updates' || !standardFlow || pending) return;
  try {
    standardFlow.apply = event.target.checked;
    standardFlow.preview = previewStandard(standardFlow.raw, state, standardFlow.apply);
    show(forms.standardPreview(standardFlow.preview, standardFlow.apply, standardFlow.page), '[name="apply_updates"]');
  } catch (error) { formError(event.target.form, error.message); }
});
function checkActive(form, at) {
  return generation === at && form.isConnected;
}
async function handleAuth(action, data, form, at) {
  const password = String(data.get('password') ?? '');
  form.querySelectorAll('[type=password]').forEach(input => { input.value = ''; });
  const initial = current;
  if (action === 'unlock') {
    const latest = await readVault();
    if (!latest) throw Error('No vault was found. Reload to create one or restore a backup.');
    const opened = await openVault(latest, password);
    if (!checkActive(form, at)) return;
    ({ state, key, envelope: current } = opened);
  } else if (action === 'create') {
    if (password !== data.get('confirm')) throw Error('The passphrases do not match.');
    const created = await createVault(blankState(), password);
    if (!checkActive(form, at)) return;
    await writeVault(created.envelope, null);
    if (!checkActive(form, at)) return;
    ({ key, envelope: current } = created);
    state = blankState();
  } else {
    if (initial && !data.has('replace')) throw Error('Confirm that you want to replace the current vault.');
    const imported = parseBackup(await readFile(data, maxBackupBytes));
    const opened = await openVault(imported, password);
    const refreshed = await encrypt(opened.state, opened.key, opened.envelope.kdf.salt);
    if (!checkActive(form, at)) return;
    await writeVault(refreshed, initial?.iv ?? null);
    if (!checkActive(form, at)) return;
    ({ state, key } = opened);
    current = refreshed;
    page = 'dashboard';
  }
  activity = Date.now();
  inactivity();
  render(true);
  announce(action === 'restore' ? 'Encrypted backup restored.' : action === 'create' ? 'Local vault created.' : 'Vault unlocked.');
}
async function saveAndRender(next, message, newPage, modal) {
  if (!await save(next)) return;
  if (newPage) page = newPage;
  render(true);
  if (modal) show(modal());
  announce(message);
}
const ACCOUNT_MONEY = ['balance', 'statement_balance', 'credit_limit', 'purchase_apr', 'promo_apr', 'minimum_payment'];
async function handleData(action, id, data, form, at) {
  const item = get(state, id);
  if (action === 'create-account') {
    const value = text(data, 'kind');
    const account = row('account', { name: text(data, 'name'), kind: value, updated_at: today(),
      ...(value === 'credit' ? {} : moneyFields(data, ['balance'])) });
    const card = value === 'credit' ? row('card_details', { parent_id: account.id, updated_at: today(), ...moneyFields(data, ['balance']) }) : null;
    return saveAndRender(put(state, account, ...[card].filter(Boolean)), 'Account added.', 'accounts');
  }
  if (action === 'edit-account') {
    const account = { ...item, name: text(data, 'name'), updated_at: today() };
    if (account.kind !== 'credit') return saveAndRender(put(state, { ...account, ...moneyFields(data, ['balance']) }), 'Account updated.');
    const previous = of(state, 'card_details').find(card => card.parent_id === account.id);
    const card = row('card_details', { parent_id: account.id, updated_at: today(),
      ...moneyFields(data, ACCOUNT_MONEY), ...getFields(data, ['promo_expiration', 'due_date']) }, previous?.id);
    return saveAndRender(put(state, account, card), 'Card details updated.');
  }
  if (action === 'transaction') {
    const attributes = getFields(data, ['name', 'category_id', 'notes']);
    const changes = item?.match_id ? {} : { ...getFields(data, ['parent_id', 'date']), ...moneyFields(data, ['amount']) };
    if (item?.source_key && item.parent_id !== changes.parent_id && !item.match_id) throw Error('Keep imported transactions on their original account.');
    const approved = item?.status !== 'review' || data.has('approve');
    const transaction = row('transaction', { ...item, ...attributes, ...changes, status: approved ? 'approved' : 'review',
      duplicate_of: approved ? '' : item?.duplicate_of ?? '' }, item?.id);
    return saveAndRender(put(state, transaction), approved ? 'Transaction saved.' : 'Transaction kept in review.',
      page === 'dashboard' ? 'transactions' : undefined);
  }
  if (action === 'match') {
    const other = get(state, text(data, 'pair'));
    if ((item.duplicate_of || other?.duplicate_of) && !data.has('verify')) throw Error('Verify the possible duplicate before matching.');
    return saveAndRender(applyMatch(state, item, other), 'Both transactions matched and approved.');
  }
  if (action === 'unmatch') return saveAndRender(unmatch(state, item), 'Both transactions returned to review.', 'review');
  if (action === 'discard-duplicate') {
    if (item.status !== 'review' || !item.duplicate_of) throw Error('This transaction is no longer marked as a possible duplicate.');
    return saveAndRender(put(state, { ...item, status: 'dismissed' }), 'Duplicate dismissed.');
  }
  if (action === 'debt') {
    const debt = row('debt', { ...getFields(data, ['name', 'owner', 'agency', 'parent_id', 'certainty', 'status', 'last_payment', 'case_ref', 'deadline']),
      ...moneyFields(data, ['balance']) }, item?.id);
    return saveAndRender(put(state, debt), 'Debt saved.', debt.status === 'active_collection' ? 'collections' : 'debts',
      () => forms.debtDetail(state, debt));
  }
  if (action === 'debt-note') {
    const values = getFields(data, ['parent_id', 'date', 'notes']);
    const saved = row(text(data, 'record_type'), values, item?.id);
    return saveAndRender(put(state, saved), 'Note saved.', undefined, () => forms.debtDetail(state, get(state, values.parent_id)));
  }
  if (action === 'calendar-item') {
    const record = row('calendar_item', { ...getFields(data, ['name', 'date', 'notes']), ...moneyFields(data, ['amount']) }, item?.id);
    const saved = await save(put(state, record));
    if (saved) { month = record.date.slice(0, 7); navigate('calendar'); announce('Calendar item saved.'); }
    return;
  }
  if (action === 'categories') {
    const name = text(data, 'name');
    if (of(state, 'category').some(category => category.id !== id && category.name.toLowerCase() === name.toLowerCase())) throw Error('This category already exists.');
    return saveAndRender(put(state, row('category', { name }, item?.id)), 'Category saved.', undefined, () => forms.categoriesForm(state));
  }
  if (action === 'preferences' || action === 'switch-layout') {
    const names = action === 'preferences' ? ['currency', 'lock_minutes'] : ['active_layout'];
    return saveAndRender(put(state, { ...settings(state), ...getFields(data, names) }), action === 'preferences' ? 'Preferences saved.' : 'Layout switched.');
  }
  if (action === 'layout') {
    const ordered = defaultPanels.map(({ key: panel }) => ({ key: panel, mode: text(data, 'mode-' + panel), position: Number(data.get('position-' + panel)) }));
    if (new Set(ordered.map(panel => panel.position)).size !== 4) throw Error('Choose a different position for each panel.');
    ordered.sort((a, b) => a.position - b.position);
    const layout = row('dashboard_layout', { name: text(data, 'name'), config: JSON.stringify(ordered.map(({ key: panel, mode }) => ({ key: panel, mode }))) },
      data.has('copy') ? undefined : item.id);
    return saveAndRender(put(state, layout, { ...settings(state), active_layout: layout.id }), 'Dashboard layout saved.');
  }
  if (action === 'filter') {
    filters = { ...filters, ...getFields(data, ['account', 'query']), limit: 100 };
    render(true);
    return;
  }
  if (action === 'export-csv') {
    if (!data.has('accept')) throw Error('Confirm that you understand this file is readable.');
    download('pocketquill-' + today() + '.csv', exportCSV(state.records), 'text/csv;charset=utf-8');
    actions.close();
    announce('Plaintext CSV downloaded.');
    return;
  }
  if (action === 'standard-file') {
    const raw = await readFile(data, CSV_LIMIT);
    if (!checkActive(form, at)) return;
    standardFlow = { raw, apply: false, preview: previewStandard(raw, state) };
    show(forms.standardPreview(standardFlow.preview, false));
    return;
  }
  if (action === 'standard-commit') {
    if (!standardFlow?.preview.count) { actions.close(); return; }
    const { next, count } = standardFlow.preview;
    if (await save(next)) {
      standardFlow = null;
      render(true);
      announce(count + ' app CSV changes saved.');
    }
    return;
  }
  if (action === 'bank-file') {
    const delimiter = String(data.get('delimiter') ?? 'auto');
    const raw = await readFile(data, CSV_LIMIT);
    if (!checkActive(form, at)) return;
    const file = loadBank(raw, delimiter);
    const account = text(data, 'parent_id');
    const template = get(state, text(data, 'template'));
    const mapping = { ...(template ? JSON.parse(template.config) : initialMapping(file.header)), delimiter };
    bankFlow = { file, account, mapping, template };
    if (template?.parent_id === account) {
      let result;
      try { result = await previewBank(file, state, account, mapping); }
      catch { /* A changed statement header needs a new mapping. */ }
      if (!checkActive(form, at)) return;
      if (result) {
        bankFlow = { ...bankFlow, templateName: '', preview: result };
        show(forms.bankPreview(state, result, ''));
        return;
      }
    }
    show(forms.bankMappingForm(state, file, account, mapping, template));
    return;
  }
  if (action === 'bank-mapping') {
    const flow = bankFlow;
    const mapping = { ...getFields(data, ['date', 'name', 'amount', 'debit', 'credit', 'reference', 'dateFormat', 'amountMode', 'decimal', 'sign']),
      delimiter: flow.mapping.delimiter };
    const name = text(data, 'templateName');
    const result = await previewBank(flow.file, state, flow.account, mapping);
    if (!checkActive(form, at)) return;
    bankFlow = { ...flow, mapping, templateName: name, preview: result };
    show(forms.bankPreview(state, result, name));
    return;
  }
  if (action === 'bank-commit') {
    const { account, template, mapping, templateName, preview } = bankFlow;
    const existing = of(state, 'bank_mapping').find(entry => entry.parent_id === account && entry.name.toLowerCase() === templateName.toLowerCase());
    const saved = templateName ? row('bank_mapping', { parent_id: account, name: templateName, config: JSON.stringify(mapping) },
      existing?.id ?? (template?.parent_id === account && template.name === templateName ? template.id : undefined)) : null;
    if (!saved && !preview.additions.length) { actions.close(); return; }
    const count = preview.additions.length;
    return saveAndRender(put(state, ...preview.additions, ...[saved].filter(Boolean)),
      count ? count + ' transactions sent to review.' : 'Bank template saved.', count ? 'review' : 'data');
  }
}
root.addEventListener('submit', async event => {
  const form = event.target;
  event.preventDefault();
  if (pending) return;
  const action = form.dataset.form;
  const data = new FormData(form);
  const submit = form.querySelector('[type=submit]');
  const at = generation;
  pending = true;
  if (submit) submit.disabled = true;
  try {
    if (['unlock', 'create', 'restore'].includes(action)) await handleAuth(action, data, form, at);
    else if (state) await handleData(action, form.dataset.id || '', data, form, at);
  } catch (error) {
    if (at === generation) formError(form, error.message);
  } finally {
    pending = false;
    if (submit) submit.disabled = false;
  }
});
async function offline() {
  if (!('serviceWorker' in navigator)) return;
  try {
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (updating) { window.location.reload(); return; }
      offlineReady = Boolean(navigator.serviceWorker.controller);
      statusOnly();
    });
    registration = await navigator.serviceWorker.register('./sw.js');
    offlineReady = Boolean(navigator.serviceWorker.controller);
    statusOnly();
    registration.addEventListener('updatefound', () => {
      registration.installing?.addEventListener('statechange', () => setTimeout(statusOnly, 100));
    });
  } catch (error) {
    console.warn('Offline setup did not complete.', error);
  }
}
async function start() {
  try {
    if (!window.isSecureContext || !window.crypto?.subtle || !window.indexedDB) throw Error('Open this app through HTTPS or localhost with browser storage available.');
    current = await readVault();
  } catch (error) {
    bootError = error.message || 'Browser storage is unavailable.';
  }
  render();
  if (!bootError) offline();
}
start();
