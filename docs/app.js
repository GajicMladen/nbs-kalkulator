import { getRates, serbianDate, todayInBelgrade } from './nbs.js';

const STORAGE_KEY = 'nbs-kalkulator';
const POPULAR = ['RSD', 'EUR', 'USD', 'CHF', 'GBP'];
const DEFAULT_STATE = {
  target: 'EUR',
  rows: [
    { amount: '100', code: 'USD' },
    { amount: '10.000', code: 'RSD' },
    { amount: '50', code: 'AUD' },
  ],
};

const NAMES = {
  RSD: 'Srpski dinar',
  EUR: 'Evro',
  USD: 'Američki dolar',
  CHF: 'Švajcarski franak',
  GBP: 'Britanska funta',
  AUD: 'Australijski dolar',
  CAD: 'Kanadski dolar',
  CNY: 'Kineski juan',
  CZK: 'Češka kruna',
  DKK: 'Danska kruna',
  HUF: 'Mađarska forinta',
  INR: 'Indijska rupija',
  JPY: 'Japanski jen',
  KWD: 'Kuvajtski dinar',
  NOK: 'Norveška kruna',
  RUB: 'Ruska rublja',
  SEK: 'Švedska kruna',
  AED: 'Dirham UAE',
  MKD: 'Makedonski denar',
  BYN: 'Beloruska rublja',
  RON: 'Rumunski lej',
  TRY: 'Turska lira',
  BAM: 'Konvertibilna marka',
  PLN: 'Poljski zlot',
  XDR: 'Specijalna prava vučenja (SDR)',
};

const LOCALE = 'sr-Latn-RS';
const money = new Intl.NumberFormat(LOCALE, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const rateFormat = new Intl.NumberFormat(LOCALE, { minimumFractionDigits: 4, maximumFractionDigits: 4 });
const inputFormat = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 6 });
const percentFormat = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 1 });
const syncTimeFormat = new Intl.DateTimeFormat(LOCALE, {
  day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Belgrade',
});

const $ = (id) => document.getElementById(id);
const els = {
  status: $('status'),
  date: $('date'),
  sync: $('sync'),
  alert: $('alert'),
  rows: $('rows'),
  addRow: $('add-row'),
  target: $('target'),
  total: $('total'),
  breakdown: $('breakdown'),
  rateTable: $('rate-table'),
  rateCount: $('rate-count'),
  source: $('source'),
  rowTemplate: $('row-template'),
};

let nextRowId = 0;
let state = loadState();
let rates = null; // { meta, list, byCode }
let loadToken = 0;

// ---------- pomoćne funkcije ----------

const escapeHtml = (value) =>
  String(value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function currencyWord(count) {
  const lastTwo = count % 100;
  const last = count % 10;
  return last >= 2 && last <= 4 && (lastTwo < 12 || lastTwo > 14) ? 'valute' : 'valuta';
}

/**
 * Pretvara tekst iz polja u broj. Prihvata srpski (1.234,56) i engleski (1,234.56) zapis,
 * a "1.000" tumači kao hiljadu. Vraća null za prazno polje i NaN za neispravan unos.
 */
function parseAmount(text) {
  let value = String(text).replace(/[\s '’_]/g, '');
  if (value === '') return null;

  const commas = (value.match(/,/g) || []).length;
  const dots = (value.match(/\./g) || []).length;
  if (commas && dots) {
    const decimal = value.lastIndexOf(',') > value.lastIndexOf('.') ? ',' : '.';
    value = value.replaceAll(decimal === ',' ? '.' : ',', '').replace(decimal, '.');
  } else if (commas > 1 || dots > 1) {
    value = value.replace(/[.,]/g, '');
  } else if (commas === 1) {
    value = value.replace(',', '.');
  } else if (dots === 1 && /^[1-9]\d{0,2}\.\d{3}$/.test(value)) {
    value = value.replace('.', '');
  }
  return /^(\d+\.?\d*|\.\d+)$/.test(value) ? Number(value) : Number.NaN;
}

// ---------- stanje ----------

function makeRow(amount = '', code = 'EUR') {
  return { id: `row-${nextRowId++}`, amount: String(amount), code: String(code) };
}

function loadState() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (saved && typeof saved.target === 'string' && Array.isArray(saved.rows) && saved.rows.length > 0) {
      return { target: saved.target, rows: saved.rows.map((row) => makeRow(row.amount ?? '', row.code ?? 'EUR')) };
    }
  } catch {
    // oštećen zapis: krećemo od podrazumevanog stanja
  }
  return { target: DEFAULT_STATE.target, rows: DEFAULT_STATE.rows.map((row) => makeRow(row.amount, row.code)) };
}

function saveState() {
  const rows = state.rows.map(({ amount, code }) => ({ amount, code }));
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ target: state.target, rows }));
}

function prepareRates(data) {
  const list = [
    { code: 'RSD', name: NAMES.RSD, unit: 1, middle: 1, rate: 1 },
    ...data.rates.map((r) => ({
      code: r.code,
      name: NAMES[r.code] || r.country,
      unit: r.unit,
      middle: r.middle,
      rate: r.middle / r.unit,
    })),
  ];
  return { meta: data, list, byCode: new Map(list.map((r) => [r.code, r])) };
}

// ---------- prikaz ----------

function currencyOptions(selected) {
  const available = rates
    ? rates.list
    : Object.keys(NAMES).map((code) => ({ code, name: NAMES[code] }));
  const popular = POPULAR.map((code) => available.find((c) => c.code === code)).filter(Boolean);
  const others = available.filter((c) => !POPULAR.includes(c.code)).sort((a, b) => a.code.localeCompare(b.code));

  const option = (c) =>
    `<option value="${c.code}"${c.code === selected ? ' selected' : ''}>${c.code} · ${escapeHtml(c.name)}</option>`;
  let html = '';
  if (!available.some((c) => c.code === selected)) {
    html += `<option value="${escapeHtml(selected)}" selected>${escapeHtml(selected)} · nema kursa</option>`;
  }
  html += `<optgroup label="Najčešće">${popular.map(option).join('')}</optgroup>`;
  html += `<optgroup label="Ostale valute">${others.map(option).join('')}</optgroup>`;
  return html;
}

function createRowElement(row) {
  const element = els.rowTemplate.content.firstElementChild.cloneNode(true);
  element.dataset.id = row.id;
  element.querySelector('.amount').value = row.amount;
  element.querySelector('.currency').innerHTML = currencyOptions(row.code);
  return element;
}

function renderRows() {
  els.rows.replaceChildren(...state.rows.map(createRowElement));
  updateRemoveButtons();
}

function refreshCurrencySelects() {
  for (const element of els.rows.children) {
    const row = state.rows.find((r) => r.id === element.dataset.id);
    if (row) element.querySelector('.currency').innerHTML = currencyOptions(row.code);
  }
  els.target.innerHTML = currencyOptions(state.target);
}

function updateRemoveButtons() {
  const onlyOne = state.rows.length === 1;
  for (const button of els.rows.querySelectorAll('.remove')) button.disabled = onlyOne;
}

function crossRateText(from, to) {
  if (from.code === to.code) return 'ista valuta';
  const rate = from.rate / to.rate;
  return rate >= 1
    ? `1 ${from.code} = ${rateFormat.format(rate)} ${to.code}`
    : `1 ${to.code} = ${rateFormat.format(1 / rate)} ${from.code}`;
}

function renderResults() {
  const items = [];
  let total = 0;
  const to = rates?.byCode.get(state.target);

  for (const row of state.rows) {
    const amount = parseAmount(row.amount);
    const input = els.rows.querySelector(`[data-id="${row.id}"] .amount`);
    input?.setAttribute('aria-invalid', String(Number.isNaN(amount)));
    if (amount === null || Number.isNaN(amount) || !rates) continue;

    const from = rates.byCode.get(row.code);
    if (!from || !to) {
      items.push({ row, amount, missing: true });
      continue;
    }
    const value = (amount * from.rate) / to.rate;
    total += value;
    items.push({ row, amount, from, value });
  }

  if (!rates || !to) {
    els.total.textContent = '–';
  } else {
    els.total.innerHTML = `${money.format(total)} <span class="code">${to.code}</span>`;
  }

  if (!rates) {
    els.breakdown.innerHTML = '<li class="empty">Kursna lista još nije učitana.</li>';
    return;
  }
  if (items.length === 0) {
    els.breakdown.innerHTML = '<li class="empty">Unesi iznos i ovde će se pojaviti konverzija.</li>';
    return;
  }

  els.breakdown.innerHTML = items
    .map((item) => {
      const fromText = `${money.format(item.amount)} ${escapeHtml(item.row.code)}`;
      if (item.missing) {
        return `<li class="item missing">
          <div class="line"><span class="from">${fromText}</span><span class="to">nema kursa</span></div>
          <div class="meta"><span>Valuta nije na izabranoj kursnoj listi, pa nije uračunata.</span></div>
        </li>`;
      }
      const share = total > 0 ? (item.value / total) * 100 : 0;
      return `<li class="item">
        <div class="line">
          <span class="from">${fromText}</span>
          <span class="to">${money.format(item.value)} ${to.code}</span>
        </div>
        <div class="meta">
          <span>${crossRateText(item.from, to)}</span>
          <span>${percentFormat.format(share)} %</span>
        </div>
        <div class="bar" aria-hidden="true"><span style="width:${share.toFixed(2)}%"></span></div>
      </li>`;
    })
    .join('');
}

function renderStatus() {
  if (!rates) return;
  const { listNumber, listDate, requestedDate, fetchedAt } = rates.meta;
  const parts = [`Zvanični srednji kurs NBS · lista br. ${listNumber} od ${serbianDate(listDate)}`];
  if (listDate !== requestedDate) parts.push(`(važi i za ${serbianDate(requestedDate)})`);
  parts.push(`· sinhronizovano ${syncTimeFormat.format(new Date(fetchedAt))}`);
  els.status.textContent = parts.join(' ');
  els.source.href = rates.meta.source;
}

function renderRateTable() {
  if (!rates) return;
  const foreign = rates.list.filter((r) => r.code !== 'RSD');
  els.rateCount.textContent = `(${foreign.length} ${currencyWord(foreign.length)})`;
  els.rateTable.innerHTML = foreign
    .map(
      (r) => `<tr>
        <td class="code">${r.code}</td>
        <td>${escapeHtml(r.name)}</td>
        <td class="num">${r.unit}</td>
        <td class="num">${rateFormat.format(r.middle)}</td>
      </tr>`,
    )
    .join('');
}

function showAlert(message, kind = 'error') {
  els.alert.hidden = !message;
  els.alert.textContent = message || '';
  els.alert.classList.toggle('warning', kind === 'warning');
}

function setBusy(busy) {
  els.sync.disabled = busy;
  els.sync.classList.toggle('busy', busy);
  els.sync.querySelector('span').textContent = busy ? 'Sinhronizujem…' : 'Sinhronizuj';
}

// ---------- učitavanje kursne liste ----------

async function loadRates({ refresh = false } = {}) {
  const token = ++loadToken;
  setBusy(true);
  showAlert(null);

  try {
    const data = await getRates(els.date.value || todayInBelgrade(), { refresh });
    if (token !== loadToken) return;

    rates = prepareRates(data);
    if (data.stale) showAlert('Sajt NBS trenutno nije dostupan, prikazana je poslednja sačuvana lista.', 'warning');
    renderStatus();
    refreshCurrencySelects();
    renderResults();
    renderRateTable();
  } catch (error) {
    if (token !== loadToken) return;
    showAlert(error.message);
    if (!rates) els.status.textContent = 'Kursna lista nije učitana.';
  } finally {
    if (token === loadToken) setBusy(false);
  }
}

// ---------- rad sa redovima ----------

function nextFreeCurrency() {
  const used = new Set(state.rows.map((r) => r.code));
  const codes = rates ? rates.list.map((r) => r.code) : Object.keys(NAMES);
  const ordered = [...POPULAR, ...codes.filter((c) => !POPULAR.includes(c))];
  return ordered.find((c) => !used.has(c) && codes.includes(c)) || 'EUR';
}

function addRow() {
  const row = makeRow('', nextFreeCurrency());
  state.rows.push(row);
  const element = createRowElement(row);
  els.rows.append(element);
  updateRemoveButtons();
  saveState();
  renderResults();
  element.querySelector('.amount').focus();
}

function removeRow(id) {
  if (state.rows.length === 1) return;
  const index = state.rows.findIndex((r) => r.id === id);
  if (index === -1) return;
  state.rows.splice(index, 1);
  els.rows.querySelector(`[data-id="${id}"]`)?.remove();
  updateRemoveButtons();
  saveState();
  renderResults();
  const neighbour = els.rows.children[Math.min(index, els.rows.children.length - 1)];
  neighbour?.querySelector('.amount').focus();
}

const rowFromEvent = (event) => {
  const element = event.target.closest('.row');
  return element && state.rows.find((r) => r.id === element.dataset.id);
};

els.rows.addEventListener('input', (event) => {
  const row = rowFromEvent(event);
  if (!row || !event.target.matches('.amount')) return;
  row.amount = event.target.value;
  saveState();
  renderResults();
});

els.rows.addEventListener('change', (event) => {
  const row = rowFromEvent(event);
  if (!row || !event.target.matches('.currency')) return;
  row.code = event.target.value;
  saveState();
  renderResults();
});

// Po izlasku iz polja iznos se zapisuje u srpskom formatu (1000.5 → 1.000,5), da se vidi kako je protumačen.
els.rows.addEventListener('focusout', (event) => {
  const row = rowFromEvent(event);
  if (!row || !event.target.matches('.amount')) return;
  const amount = parseAmount(row.amount);
  if (amount === null || Number.isNaN(amount)) return;
  row.amount = inputFormat.format(amount);
  event.target.value = row.amount;
  saveState();
});

els.rows.addEventListener('keydown', (event) => {
  if (event.key !== 'Enter' || !event.target.matches('.amount')) return;
  event.preventDefault();
  const element = event.target.closest('.row');
  const next = element.nextElementSibling;
  if (next) next.querySelector('.amount').focus();
  else addRow();
});

els.rows.addEventListener('click', (event) => {
  const button = event.target.closest('.remove');
  if (button) removeRow(button.closest('.row').dataset.id);
});

els.addRow.addEventListener('click', addRow);

els.target.addEventListener('change', () => {
  state.target = els.target.value;
  saveState();
  renderResults();
});

els.date.addEventListener('change', () => {
  if (!els.date.value) els.date.value = todayInBelgrade();
  loadRates();
});

els.sync.addEventListener('click', () => loadRates({ refresh: true }));

// ---------- start ----------

els.date.value = todayInBelgrade();
els.date.max = els.date.value;
renderRows();
els.target.innerHTML = currencyOptions(state.target);
renderResults();
loadRates();
