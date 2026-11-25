import {
  accountKinds, calendarEvents, cents, certaintyLabels, get, money, of, panelNames, settings, statuses, today, totals,
} from './model.js';

export const e = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char]);
export const escMoney = (state, value) => e(money(state, value));
export const formatDate = value => value ? new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(value + 'T00:00:00Z')) : '—';
export const badge = (value, tone = '') => `<span class="badge ${tone}">${e(value)}</span>`;
export const button = (label, action, id = '', type = 'secondary') => `<button class="button ${type}" type="button" data-action="${action}"${id ? ` data-id="${e(id)}"` : ''}>${e(label)}</button>`;
export const empty = (heading, copy, action = '') => `<div class="empty"><strong>${e(heading)}</strong><p>${e(copy)}</p>${action}</div>`;
export const heading = (title, description, actions = '') => `<header class="page-heading"><div><h1>${e(title)}</h1><p>${e(description)}</p></div>${actions ? `<div class="actions">${actions}</div>` : ''}</header>`;
export const options = (values, picked, optional) => (optional === undefined ? '' : `<option value="">${e(optional)}</option>`) + Object.entries(values).map(([value, label]) =>
  `<option value="${e(value)}"${value === picked ? ' selected' : ''}>${e(label)}</option>`).join('');
export const pickRows = rows => Object.fromEntries(rows.map(item => [item.id, item.name]));
export function field(label, key, value = '', attrs = '') {
  return `<label><span>${e(label)}</span><input name="${key}" value="${e(value)}" ${attrs}></label>`;
}
export const dropdown = (label, key, list, value, optional, attrs = '') =>
  `<label><span>${e(label)}</span><select name="${key}" ${attrs}>${options(list, value, optional)}</select></label>`;
export const note = (label, key, value = '') =>
  `<label><span>${e(label)}</span><textarea name="${key}" maxlength="12000" rows="4">${e(value)}</textarea></label>`;
export const description = pairs => `<dl class="details">${pairs.map(([label, value]) => `<div><dt>${e(label)}</dt><dd>${e(value ?? '—')}</dd></div>`).join('')}</dl>`;
export const brand = `<img class="brand-mark" src="./assets/PocketQuill-03-wallet.svg" width="34" height="34" alt=""><span>PocketQuill</span>`;
const nav = [
  ['dashboard', 'Overview', '▦'], ['transactions', 'Transactions', '⇄'], ['review', 'Review inbox', '▤'],
  ['accounts', 'Accounts & cards', '▱'], ['collections', 'Collections', '◇'], ['debts', 'Debt history', '≡'],
  ['calendar', 'Calendar', '▣'], ['data', 'Data & settings', '⚙'],
];
export function shell(state, page, appStatus, content) {
  const review = of(state, 'transaction').filter(item => item.status === 'review').length;
  function menu(group, label) {
    return `<div class="nav-group"><span class="nav-label">${label}</span>${group.map(([key, title, icon]) => `<button type="button" class="nav-link${key === page ? ' active' : ''}" data-action="navigate" data-id="${key}"${key === page ? ' aria-current="page"' : ''}><span class="nav-icon" aria-hidden="true">${icon}</span><span>${title}</span>${key === 'review' && review ? `<span class="nav-count">${review}</span>` : ''}</button>`).join('')}</div>`;
  }
  return `<div class="app-layout">
    <aside class="sidebar"><div class="brand">${brand}</div><nav aria-label="Workspace">${menu(nav.slice(0, 4), 'Workspace')}${menu(nav.slice(4, 7), 'Obligations')}${menu(nav.slice(7), 'Preferences')}</nav>
    <div class="sidebar-foot"><span class="privacy-dot"></span><div><strong>Local vault</strong><small>Encrypted on this device</small></div></div></aside>
    <div class="workspace"><header class="topbar"><div class="mobile-brand brand">${brand}</div><p class="top-context">Personal workspace</p><div class="top-tools">${appStatus}${button('Lock vault', 'lock')}</div></header>
    <main id="content" tabindex="-1" class="content">${content}</main></div>
    <dialog id="dialog" aria-labelledby="dialog-title"></dialog>
  </div>`;
}
export function locked(hasVault, appStatus) {
  const title = hasVault ? 'Unlock your vault' : 'Create your local vault';
  return `<div class="welcome">
    <section class="welcome-intro"><div class="brand">${brand}</div>
    <div class="intro-copy"><p class="eyebrow">PERSONAL FINANCE WORKSPACE</p><p class="intro-title">A clear view of<br>your money.</p>
    <p>PocketQuill is a free, offline-capable personal finance app. Import bank CSVs, review transactions, track credit cards, due dates, and collections, and customize your dashboard. Your records stay in an encrypted vault on your device.</p></div>
    <div class="welcome-art" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div>
    <div class="welcome-foot"><span class="privacy-dot"></span> Built for offline use</div></section>
    <main id="content" class="welcome-main"><div class="welcome-card">
    <h1>${title}</h1><p>${hasVault ? 'Enter the passphrase for the vault in this browser.' : 'Choose a passphrase with at least 12 characters. Several unrelated words are easier to remember and harder to guess.'}</p>
    <form data-form="${hasVault ? 'unlock' : 'create'}">
      <label><span>Vault passphrase</span><input type="password" name="password" autocomplete="off" required ${hasVault ? '' : 'minlength="12"'}></label>
      ${hasVault ? '' : '<label><span>Confirm passphrase</span><input type="password" name="confirm" autocomplete="off" required minlength="12"></label>'}
      <p class="form-error" role="alert" hidden></p><button class="button primary" type="submit">${title}</button>
    </form>
    <div class="welcome-note">A forgotten passphrase cannot be recovered. Clearing website data can remove the vault. Keep an encrypted backup somewhere safe.</div>
    <div class="welcome-actions">${button('Restore encrypted backup', 'restore', '', 'text')}${appStatus}</div>
    </div></main><dialog id="dialog" aria-labelledby="dialog-title"></dialog></div>`;
}
export function dialog(title, body, formKey = '', submit = 'Save', id = '') {
  const footer = `<footer class="dialog-actions">${button(formKey ? 'Cancel' : 'Close', 'close')}${formKey ? `<button class="button primary" type="submit">${e(submit)}</button>` : ''}</footer>`;
  return `<div class="dialog-head"><h2 id="dialog-title">${e(title)}</h2><button type="button" class="icon-button" data-action="close" aria-label="Close dialog">×</button></div>
    ${formKey ? `<form data-form="${formKey}" data-id="${e(id)}">${body}<p class="form-error" role="alert" hidden></p>${footer}</form>`
      : `<div class="dialog-body">${body}${footer}</div>`}`;
}
function stats(pairs) {
  return `<div class="metrics">${pairs.map(([title, amount, hint]) => `<div><span>${e(title)}</span><strong>${e(amount)}</strong>${hint ? `<small>${e(hint)}</small>` : ''}</div>`).join('')}</div>`;
}
function bars(items, unit = '') {
  if (!items.length) return '';
  const max = Math.max(1, ...items.map(item => Math.abs(item[1])));
  return `<ul class="bars" aria-label="Chart values">${items.map(([label, value, text, tone]) =>
    `<li><div><span>${e(label)}</span><strong>${e(text + unit)}</strong></div><span class="bar-track" aria-hidden="true"><i class="${tone || ''}" style="width:${Math.abs(value) / max * 100}%"></i></span></li>`).join('')}</ul>`;
}
function panel(state, panel, summary, events) {
  const format = value => money(state, value);
  if (panel.key === 'cash') {
    const cash = of(state, 'account').filter(item => ['checking', 'savings', 'cash'].includes(item.kind) && cents(item.balance) !== null);
    return stats([['Known cash balances', format(summary.cash)], ['Upcoming dates', events.length, 'Next 30 days']]) +
      (panel.mode === 'chart' && cash.length ? bars(cash.slice(0, 8).map(item => [item.name, cents(item.balance), format(cents(item.balance))]))
        : events.length ? `<ul class="simple-list">${events.slice(0, 3).map(item => `<li><span>${e(item.name)}${cents(item.amount) === null ? '' : ` <small>· ${escMoney(state, cents(item.amount))}</small>`}</span><time datetime="${e(item.date)}">${e(formatDate(item.date))}</time></li>`).join('')}</ul>`
          : `<p class="panel-empty">${cash.length ? 'No upcoming dates in the next 30 days.' : 'Add an account balance or schedule a bill to see it here.'}</p>`);
  }
  if (panel.key === 'spending') {
    const month = today().slice(0, 7);
    const hasActivity = of(state, 'transaction').some(item => item.status === 'approved' && !item.match_id && item.date.startsWith(month));
    const items = hasActivity ? [['Income', summary.income, format(summary.income)], ['Spending', summary.spending, format(summary.spending), 'warm']] : [];
    return stats([['Net cash flow', format(summary.net)], ['Spending', format(summary.spending), 'This month']]) +
      (!hasActivity ? '<p class="panel-empty">Approve transactions to see this month’s cash flow.</p>' :
        panel.mode === 'chart' ? bars(items) : `<p class="panel-empty">${escMoney(state, summary.income)} received this month. Matched transfers and card payments are excluded.</p>`);
  }
  if (panel.key === 'cards') {
    const linked = new Set(of(state, 'debt').map(item => item.parent_id).filter(Boolean));
    const cards = of(state, 'card_details').filter(item => !linked.has(item.parent_id) && cents(item.credit_limit) > 0 && cents(item.balance) !== null);
    return stats([['Current balance', format(summary.cardBalance)], ['Utilization', summary.utilization === null ? '—' : (summary.utilization * 100).toFixed(1) + '%']]) +
      (summary.utilization === null ? '<p class="panel-empty">Enter a card balance and limit to see utilization.</p>' :
        panel.mode === 'chart' ? bars(cards.slice(0, 8).map(item => {
          const percent = Math.max(0, cents(item.balance) / cents(item.credit_limit) * 100);
          return [get(state, item.parent_id).name, percent, percent.toFixed(1), 'mint'];
        }), '%') : `<p class="panel-empty">Balances and limits from ${cards.length} ${cards.length === 1 ? 'card' : 'cards'} with both values.</p>`);
  }
  const items = of(state, 'debt').filter(item => item.status !== 'paid_off');
  const chart = Object.keys(statuses).map(key => [statuses[key], items.filter(item => item.status === key).length])
    .filter(([, value]) => value > 0).map(([label, value]) => [label, value, String(value), 'warm']);
  return stats([['Confirmed outstanding', format(summary.debt)], ['In active collection', summary.collections]]) +
    (panel.mode === 'chart' && chart.length ? bars(chart) : '') +
    `<p class="panel-empty">${items.length ? 'Disputed or unverified amounts: ' + (summary.uncertain === null ? '—' : format(summary.uncertain)) : 'Add a debt to track its status and balance.'}</p>`;
}
export function dashboard(state) {
  const layout = get(state, settings(state).active_layout);
  const panels = JSON.parse(layout.config);
  const summary = totals(state);
  const date = new Date();
  const month = new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' }).format(date);
  const end = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 30);
  const events = calendarEvents(state).filter(item => item.date >= today(date) && item.date <= today(end));
  return `<header class="dashboard-header"><div><p class="eyebrow">${e(month)}</p><h1>Overview</h1><p>Balances, activity and upcoming obligations at a glance.</p></div>
    <div class="actions">${button('Import CSV', 'navigate', 'data')}${button('Add transaction', 'transaction', '', 'primary')}</div></header>
    <section class="overview-band" aria-label="Financial snapshot"><div class="band-copy"><h2>Your financial snapshot</h2><p>Based on the balances and transactions in your vault.</p></div>
    ${stats([['Cash on hand', money(state, summary.cash)], ['Monthly cash flow', money(state, summary.net)], ['Confirmed debt', money(state, summary.debt)]])}</section>
    <div class="section-line"><div><h2>Dashboard</h2><p>Layout · ${e(layout.name)}</p></div><div class="actions">${button('Switch layout', 'switch-layout')}${button('Customize', 'layout')}</div></div>
    <div class="panel-grid">${panels.map(config => `<section class="panel panel-${config.key}"><header><span class="panel-symbol" aria-hidden="true">${({ cash: '▣', spending: '≋', cards: '▱', debt: '◇' })[config.key]}</span><h3>${e(panelNames[config.key])}</h3><span class="mode">${e(config.mode)}</span></header>${panel(state, config, summary, events)}</section>`).join('')}</div>`;
}
export function transactions(state, review, filters) {
  const accounts = of(state, 'account');
  const accountList = pickRows(accounts);
  const categoryList = pickRows(of(state, 'category'));
  const items = of(state, 'transaction').filter(item => review ? item.status === 'review' : item.status === 'approved')
    .filter(item => !filters?.account || item.parent_id === filters.account)
    .filter(item => !filters?.query || [item.name, item.notes, categoryList[item.category_id]].some(value => value?.toLowerCase().includes(filters.query.toLowerCase())))
    .sort((a, b) => b.date.localeCompare(a.date));
  const limit = filters?.limit ?? 100;
  const list = items.slice(0, limit);
  const filterBar = review ? '' : `<form class="filter-bar" data-form="filter">${field('Search transactions', 'query', filters?.query || '', 'type="search" placeholder="Description or category"')}
    ${dropdown('Account', 'account', accountList, filters?.account, 'All accounts')}<button class="button secondary" type="submit">Filter</button></form>`;
  const rows = list.map(item => {
    const matched = get(state, item.match_id);
    const credit = matched && [item, matched].some(payment => get(state, payment.parent_id)?.kind === 'credit');
    const stateLabel = item.match_id ? badge(credit ? 'Card payment' : 'Transfer', 'mint') :
      item.duplicate_of ? badge('Possible duplicate', 'amber') : e(categoryList[item.category_id] ?? (review ? 'Needs review' : 'Uncategorized'));
    return `<tr><td>${e(formatDate(item.date))}</td><td><strong>${e(item.name)}</strong><small>${e(accountList[item.parent_id])}</small></td>
      <td>${stateLabel}</td><td class="number">${escMoney(state, cents(item.amount))}</td><td class="row-actions">${button(review ? 'Review' : 'Edit', 'transaction', item.id, 'text')}</td></tr>`;
  }).join('');
  return heading(review ? 'Review inbox' : 'Transactions', review ?
    'Review categories, possible duplicates, transfers and card payments before approving bank imports.' :
    'Approved activity across your accounts, including matched transfers and card payments.',
  review ? button('Import bank CSV', 'navigate', 'data', 'primary') : button('Add transaction', 'transaction', '', 'primary')) +
  filterBar + (list.length ? `<div class="surface"><div class="table-scroll"><table><caption class="sr-only">${review ? 'Transactions awaiting review' : 'Approved transactions'}</caption><thead><tr><th>Date</th><th>Description</th><th>Category or status</th><th class="number">Amount</th><th><span class="sr-only">Actions</span></th></tr></thead><tbody>${rows}</tbody></table></div>
    ${items.length > list.length ? `<div class="surface-pad">${button('Show more', 'show-more')}</div>` : ''}</div>`
    : empty(review ? 'Inbox is clear' : 'No transactions to show', review ? 'New bank rows will wait here for your review.' : 'Add a transaction or approve an import to see your activity.'));
}
export function accounts(state) {
  const rows = of(state, 'account');
  const cards = new Map(of(state, 'card_details').map(item => [item.parent_id, item]));
  const linked = new Set(of(state, 'debt').map(item => item.parent_id));
  return heading('Accounts & cards', 'Maintain balances, credit limits and payment dates. Use account nicknames.', button('Add account', 'account', '', 'primary')) +
    (rows.length ? `<div class="panel-grid">${rows.map(item => {
      const card = cards.get(item.id);
      const balance = cents(card?.balance);
      const limit = cents(card?.credit_limit);
      const utilization = balance !== null && limit > 0 ? (Math.max(0, balance) / limit * 100).toFixed(1) + '%' : '—';
      const apr = value => value ? value + '%' : '—';
      return `<article class="surface surface-pad entity"><header><div><h2>${e(item.name)}</h2><p>${e(accountKinds[item.kind])}${linked.has(item.id) ? ' · Linked to debt' : ''}</p></div>${button('Edit', 'account', item.id)}</header>
        ${item.kind === 'credit' ? description([
          ['Current balance', money(state, balance)], ['Statement balance', money(state, cents(card?.statement_balance))],
          ['Credit limit', money(state, limit)], ['Utilization', utilization], ['Purchase APR', apr(card?.purchase_apr)],
          ['Promotional APR', apr(card?.promo_apr)], ['Promotion ends', formatDate(card?.promo_expiration)],
          ['Minimum payment', money(state, cents(card?.minimum_payment))], ['Payment due', formatDate(card?.due_date)],
          ['Last updated', formatDate(card?.updated_at)],
        ]) : description([['Current balance', money(state, cents(item.balance))], ['Last updated', formatDate(item.updated_at)]])}</article>`;
    }).join('')}</div>` : empty('Set up your first account', 'Add checking, savings or a credit card before importing bank activity.'));
}
export function debts(state, active) {
  const all = of(state, 'debt');
  const debts = all.filter(item => active ? item.status === 'active_collection' : item.status !== 'active_collection');
  const open = debts.filter(item => item.status !== 'paid_off');
  const confirmed = open.filter(item => item.certainty === 'confirmed' && cents(item.balance) !== null);
  const total = confirmed.reduce((sum, item) => sum + cents(item.balance), 0);
  return heading(active ? 'Collections' : 'Debt history', active ?
    'Debts that are being actively collected, with current owners, agencies and dated notes.' :
    'Delinquent, charged-off, inactive and paid-off debts, including records still awaiting referral.', button('Add debt', 'debt', '', 'primary')) +
    (debts.length ? `<div class="surface surface-pad debt-summary">${stats([['Confirmed outstanding', money(state, confirmed.length || !open.length ? total : null)], ['Records', debts.length]])}</div>
    <div class="panel-grid">${debts.map(item => {
      const notes = state.records.filter(record => ['call_note', 'legal_note'].includes(record.record_type) && record.parent_id === item.id);
      return `<article class="surface surface-pad entity"><header><div><h2>${e(item.name)}</h2><p>${badge(statuses[item.status], active ? 'amber' : '')} ${badge(certaintyLabels[item.certainty], item.certainty === 'confirmed' ? 'mint' : 'amber')}</p></div>${button('Open debt', 'debt-detail', item.id)}</header>
        ${description([['Recorded balance', money(state, cents(item.balance))], ['Current owner', item.owner], ['Collecting agency', item.agency],
          ['Last payment', formatDate(item.last_payment)], ['Deadline', formatDate(item.deadline)], ['Dated notes', notes.length]]
          .map(([key, value]) => [key, value === '' ? null : value]))}</article>`;
    }).join('')}</div>` : empty(active ? 'No active collections' : 'No debts in history', active ?
      'Set a debt to Active collection to keep its balance and notes here.' : 'Add a debt or close an existing collection to track it here.'));
}
export function calendar(state, month) {
  const [year, number] = month.split('-').map(Number);
  const sample = new Date(year, number - 1, 1);
  const title = new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' }).format(sample);
  const items = calendarEvents(state).filter(item => item.date.startsWith(month));
  const count = new Date(year, number, 0).getDate();
  const labels = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const days = Array.from({ length: count }, (_, i) => month + '-' + String(i + 1).padStart(2, '0'));
  return heading('Calendar', 'See card payments, promotion expirations, debt deadlines and your own dates.', button('Add date', 'calendar-item', '', 'primary')) +
    `<section class="surface surface-pad calendar"><header><h2>${e(title)}</h2><div class="actions">${button('Previous', 'calendar-shift', '-1')}${button('Today', 'calendar-shift', '0')}${button('Next', 'calendar-shift', '1')}</div></header>
    <div class="calendar-grid" aria-hidden="true">${labels.map(label => `<div class="weekday">${label}</div>`).join('')}
    ${'<div class="cal-blank"></div>'.repeat(sample.getDay())}${days.map(day => {
      const events = items.filter(item => item.date === day);
      return `<div class="cal-day${day === today() ? ' cal-today' : ''}"><span>${Number(day.slice(-2))}</span>${events.slice(0, 2).map(item => `<span class="cal-event">${e(item.name)}</span>`).join('')}${events.length > 2 ? `<small>+${events.length - 2} more</small>` : ''}</div>`;
    }).join('')}</div></section><h2 class="calendar-list-heading">Dates this month</h2>
    ${items.length ? `<ul class="surface event-list">${items.map(item => `<li><time datetime="${e(item.date)}">${e(formatDate(item.date))}</time><div><strong>${e(item.name)}</strong><small>${e(item.eventKind)}${item.notes ? ' · ' + e(item.notes) : ''}</small></div>
      <span>${escMoney(state, cents(item.amount))}</span>${item.eventKind === 'Calendar item' ? button('Edit', 'calendar-item', item.id, 'text') : ''}</li>`).join('')}</ul>` :
      empty('No dates this month', 'Add a calendar item, card due date, promotion expiration or debt deadline.')}`;
}
export function dataPage(state) {
  const mappings = of(state, 'bank_mapping');
  const link = (label, href) => `<a class="button text" href="${href}" download>${label}</a>`;
  return heading('Data & settings', 'Manage imports, backups and your local vault preferences.') +
    `<div class="panel-grid data-grid">
    <section class="surface surface-pad"><h2>Bank CSV</h2><p>Map a statement from your bank or card. New rows go to the review inbox.</p>
      <div class="actions">${button('Import bank CSV', 'bank-import', '', 'primary')}</div>
      ${mappings.length ? `<ul class="simple-list">${mappings.map(item => `<li><span>${e(item.name)} <small>· ${e(get(state, item.parent_id).name)}</small></span>${button('Use template', 'bank-import', item.id, 'text')}</li>`).join('')}</ul>` : '<p class="panel-empty">Saved templates will appear here.</p>'}</section>
    <section class="surface surface-pad"><h2>PocketQuill CSV</h2><p>Set up or round-trip the whole app with one versioned CSV file. Exported files contain readable records.</p>
      <div class="actions">${button('Import app CSV', 'standard-import', '', 'primary')}${button('Export plaintext CSV', 'export-csv')}</div>
      <div class="text-actions">${link('Blank template', './assets/ledger-template.csv')}${link('Synthetic sample', './assets/ledger-sample.csv')}${link('Field guide', './assets/CSV-FIELD-GUIDE.md')}</div></section>
    <section class="surface surface-pad"><h2>Encrypted vault backup</h2><p>Save an encrypted backup before clearing browser data or moving to a new device.</p>
      <div class="actions">${button('Download backup', 'backup', '', 'primary')}${button('Restore backup', 'restore')}</div>
      <p>To move between Safari and an installed Home Screen app, download the backup to Files, open the destination app, then restore with the same passphrase.</p></section>
    <section class="surface surface-pad"><h2>Vault preferences</h2><p>Currency for display, inactivity lock and category management.</p>
      <div class="actions">${button('Edit preferences', 'preferences')}${button('Manage categories', 'categories')}</div>
      <p>Vault passphrases cannot be recovered. Browser storage belongs to this site and may be removed when website data is cleared.</p></section></div>`;
}
