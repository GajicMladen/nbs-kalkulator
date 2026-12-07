// Preuzimanje zvaničnog srednjeg kursa dinara direktno sa sajta Narodne banke Srbije.
//
// NBS dozvoljava čitanje iz browsera (CORS), pa aplikaciji ne treba server. NBS nema JSON API,
// pa radimo u dva koraka:
//   1. otvorimo stranicu "Pretraga po datumu" i iz nje izvučemo ID kursne liste,
//   2. preuzmemo tu listu kao CSV (decimalna tačka, jednostavan format).
// Preuzete liste čuvamo u localStorage, da isti dan ne preuzimamo ponovo.

const BASE_URL = 'https://webappcenter.nbs.rs/ExchangeRateWebApp/ExchangeRate';
const MIDDLE_RATE_LIST = 3; // 1 = za devize, 2 = efektiva, 3 = srednji kurs
const REQUEST_TIMEOUT_MS = 15_000;
const TODAY_CACHE_TTL_MS = 60 * 60 * 1000;
const CACHE_KEY = 'nbs-kalkulator:kursne-liste';
const MAX_CACHED_LISTS = 60;

// Nacionalne valute zamenjene evrom: NBS ih i dalje objavljuje, ali se više ne koriste.
const LEGACY_CODES = new Set(['ATS', 'BEF', 'DEM', 'ESP', 'FIM', 'FRF', 'GRD', 'IEP', 'ITL', 'LUF', 'PTE']);

export class NbsError extends Error {
  constructor(message, { notPublished = false } = {}) {
    super(message);
    this.notPublished = notPublished;
  }
}

/** Današnji datum u Beogradu, u obliku YYYY-MM-DD. */
export function todayInBelgrade(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Belgrade' }).format(now);
}

export function serbianDate(iso) {
  const [y, m, d] = iso.split('-');
  return `${d}.${m}.${y}.`;
}

function isoFromSerbianDate(value) {
  const [d, m, y] = value.replace(/\.$/, '').split('.');
  return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
}

async function download(url) {
  let response;
  try {
    response = await fetch(url, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
  } catch {
    throw new NbsError('Sajt Narodne banke Srbije trenutno nije dostupan.');
  }
  if (!response.ok) throw new NbsError(`Sajt Narodne banke Srbije je vratio grešku ${response.status}.`);
  return response.text();
}

function parseCsv(csv) {
  // Kolone: Br. kursne liste, Datum, Šifra valute, Naziv zemlje, Oznaka, Važi za, Srednji kurs
  const lines = csv.replace(/^﻿/, '').split(/\r?\n/).slice(1);
  let listNumber = null;
  let listDate = null;
  const rates = [];

  for (const line of lines) {
    const fields = line.split(',').map((field) => field.trim());
    if (fields.length < 7) continue;

    // Naziv zemlje može sadržati zarez, zato ostale kolone čitamo s početka i s kraja reda.
    const [number, date] = fields;
    const [code, unit, middle] = fields.slice(-3);
    const units = Number(unit);
    const middleRate = Number(middle);
    if (!/^[A-Z]{3}$/.test(code) || !(units > 0) || !(middleRate > 0)) continue;

    listNumber ??= Number(number);
    listDate ??= isoFromSerbianDate(date);
    if (LEGACY_CODES.has(code)) continue;
    rates.push({ code, country: fields.slice(3, -3).join(', '), unit: units, middle: middleRate });
  }

  if (rates.length === 0) throw new NbsError('Kursna lista sa sajta NBS nije mogla da se pročita.');
  return { listNumber, listDate, rates };
}

/** Preuzima srednji kurs koji važi za dati dan (za vikend i praznike NBS vraća poslednju objavljenu listu). */
async function fetchFromNbs(isoDate) {
  const searchUrl = `${BASE_URL}/IndexByDate?isSearchExecuted=true&Date=${serbianDate(isoDate).slice(0, -1)}&ExchangeRateListTypeID=${MIDDLE_RATE_LIST}`;
  const page = await download(searchUrl);

  const listId = page.match(/ExchangeRateListID=([0-9a-f-]{36})/i)?.[1];
  if (!listId) {
    throw new NbsError(`Za ${serbianDate(isoDate)} kursna lista još nije objavljena.`, { notPublished: true });
  }

  const csv = await download(`${BASE_URL}/Download?ExchangeRateListID=${listId}&Format=csv`);
  return {
    requestedDate: isoDate,
    ...parseCsv(csv),
    fetchedAt: new Date().toISOString(),
    source: searchUrl,
  };
}

function readCache() {
  try {
    return JSON.parse(localStorage.getItem(CACHE_KEY)) || {};
  } catch {
    return {};
  }
}

function writeCache(isoDate, list) {
  const cache = readCache();
  cache[isoDate] = list;
  const dates = Object.keys(cache).sort();
  while (dates.length > MAX_CACHED_LISTS) delete cache[dates.shift()];
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(cache));
  } catch {
    // pun ili nedostupan localStorage: lista će se samo preuzeti ponovo sledeći put
  }
}

/**
 * Lista je konačna ako je preuzeta posle dana na koji se odnosi; takvu čuvamo trajno.
 * Listu za današnji dan osvežavamo najviše jednom na sat, jer NBS može objaviti novu tokom dana.
 */
function isFresh(cached, isoDate) {
  if (!cached?.fetchedAt) return false;
  const fetchedAt = new Date(cached.fetchedAt);
  if (todayInBelgrade(fetchedAt) > isoDate) return true;
  return Date.now() - fetchedAt.getTime() < TODAY_CACHE_TTL_MS;
}

export async function getRates(isoDate, { refresh = false } = {}) {
  if (isoDate > todayInBelgrade()) throw new NbsError('Kursna lista za datum u budućnosti ne postoji.');

  const cached = readCache()[isoDate];
  if (!refresh && isFresh(cached, isoDate)) return cached;

  try {
    const list = await fetchFromNbs(isoDate);
    writeCache(isoDate, list);
    return list;
  } catch (error) {
    // Ako je NBS nedostupan, bolje prikazati poslednju sačuvanu listu nego ništa.
    if (cached && !error.notPublished) return { ...cached, stale: true };
    throw error;
  }
}
