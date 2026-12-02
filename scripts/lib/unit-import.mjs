// Unit import: reads the units CSV format documented in docs/unit-import.md
// (one row per physical unit) and inserts the units plus their history —
// check-ups, services and free-text notes become unit notes, i.e. `messages`
// rows with unit_id set (see src/db/schema.ts).
//
// Shared by scripts/import-units.mjs (import a file into the local db) and
// scripts/seed-example-catalog.mjs (seed the example catalog's units).

import { parseCsvRecords } from './csv.mjs';

export const UNIT_CSV_COLUMNS = [
  'item',
  'brand',
  'model',
  'serial_number',
  'marking',
  'manufactured',
  'purchased',
  'status',
  'opts',
  'checked',
  'serviced',
  'notes',
];

const UNIT_STATUSES = ['active', 'out_of_service', 'retired'];

// Same labels and "Status: A → B — reason" shape as the notes the admin UI
// writes on a status change (src/lib/units.ts), so imported history reads the
// same as history made in the app.
const STATUS_LABELS = { active: 'Active', out_of_service: 'Out of service', retired: 'Retired' };
const statusNote = (from, to, reason) => `Status: ${STATUS_LABELS[from]} → ${STATUS_LABELS[to]} — ${reason}`;

// Author of a note whose entry names nobody.
export const DEFAULT_AUTHOR = 'Import';

// Separates the entries of a list cell (opts, checked, serviced, notes).
const LIST_SEPARATOR = '|';

function todayInOslo() {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Oslo' }).format(new Date());
}

function isRealDate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

/**
 * A YYYY-MM-DD date, not in the future. `allowPartial` also accepts YYYY and
 * YYYY-MM (for manufactured/purchased, where often only the year is known),
 * stored as the first day of that year/month because the db column holds a
 * full date.
 */
function parseDate(value, label, { allowPartial = false } = {}) {
  let iso = value;
  if (allowPartial && /^\d{4}$/.test(value)) iso = `${value}-01-01`;
  else if (allowPartial && /^\d{4}-\d{2}$/.test(value)) iso = `${value}-01`;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso) || !isRealDate(iso)) {
    throw new Error(`${label} "${value}" is not a date (YYYY-MM-DD${allowPartial ? ', YYYY-MM or YYYY' : ''})`);
  }
  if (iso > todayInOslo()) throw new Error(`${label} ${value} is in the future`);
  return iso;
}

function splitList(cell) {
  return cell
    .split(LIST_SEPARATOR)
    .map((s) => s.trim())
    .filter(Boolean);
}

// "colour: Blue | length: 58 m" → { colour: 'Blue', length: '58 m' }
function parseOpts(cell) {
  const opts = {};
  for (const entry of splitList(cell)) {
    const i = entry.indexOf(':');
    if (i <= 0) throw new Error(`opts entry "${entry}" is not "key: value"`);
    const key = entry.slice(0, i).trim();
    const value = entry.slice(i + 1).trim();
    if (!value) throw new Error(`opts entry "${entry}" has no value`);
    opts[key] = value;
  }
  return opts;
}

// "2025-04-24 TOH" or "2025-04-24" → { date, author }
function parseEvents(cell, label) {
  return splitList(cell).map((entry) => {
    const m = entry.match(/^(\S+)(?:\s+(.+))?$/);
    return { date: parseDate(m[1], `${label} date`), author: m[2]?.trim() || null };
  });
}

// "2025-06-14 TOH: Cut to 58 m" or "2025-06-14: Cut to 58 m" → { date, author, text }
function parseNotes(cell) {
  return splitList(cell).map((entry) => {
    const m = entry.match(/^(\d{4}-\d{2}-\d{2})(?:\s+([^:]+?))?\s*:\s*(.+)$/);
    if (!m) throw new Error(`note "${entry}" is not "YYYY-MM-DD [author]: text"`);
    return { date: parseDate(m[1], 'note date'), author: m[2]?.trim() || null, text: m[3].trim() };
  });
}

// Same-day history needs a stable order: a check-up, then the unit going out
// of service, then free-text notes, then it coming back from service.
const ORDER = { check: 0, out: 1, note: 2, back: 3 };

/**
 * Turns a unit's checked/serviced/notes cells into the dated notes to store.
 * A service is recorded as the unit going out of service at its latest
 * check-up on or before the service date and after the previous service (or
 * on the service date itself if there is none), and back to active on the
 * service date.
 */
function buildHistory(checks, services, notes) {
  const history = [];
  for (const c of checks) {
    history.push({ kind: 'check', date: c.date, author: c.author, text: c.author ? `Checked by ${c.author}.` : 'Checked.' });
  }
  // Only check-ups since the previous service can start this one: an earlier
  // one would date this outage before the unit came back from the last.
  let previousService = '';
  for (const s of [...services].sort((a, b) => a.date.localeCompare(b.date))) {
    const lastCheck = checks
      .filter((c) => c.date > previousService && c.date <= s.date)
      .map((c) => c.date)
      .sort()
      .at(-1);
    previousService = s.date;
    history.push({
      kind: 'out',
      date: lastCheck ?? s.date,
      author: s.author,
      text: statusNote('active', 'out_of_service', 'Sent for service.'),
    });
    history.push({
      kind: 'back',
      date: s.date,
      author: s.author,
      text: statusNote('out_of_service', 'active', s.author ? `Serviced by ${s.author}.` : 'Serviced.'),
    });
  }
  for (const n of notes) history.push({ kind: 'note', ...n });
  return history.sort((a, b) => a.date.localeCompare(b.date) || ORDER[a.kind] - ORDER[b.kind]);
}

/**
 * Parses and validates units CSV text. Never throws on bad rows: returns
 * every problem found as `errors` ({ line, message }) so a whole file can be
 * fixed in one go.
 */
export function parseUnitsCsv(text) {
  const { header, records } = parseCsvRecords(text);
  const errors = [];
  const unknown = header.filter((h) => !UNIT_CSV_COLUMNS.includes(h));
  if (unknown.length) errors.push({ line: 1, message: `unknown column(s): ${unknown.join(', ')}` });
  if (!header.includes('item')) errors.push({ line: 1, message: 'missing the required "item" column' });
  if (errors.length) return { units: [], errors };

  const units = [];
  for (const r of records) {
    try {
      if (!r.item) throw new Error('item is empty');
      const status = r.status || 'active';
      if (!UNIT_STATUSES.includes(status)) throw new Error(`status "${status}" is not one of ${UNIT_STATUSES.join(', ')}`);
      const checks = parseEvents(r.checked ?? '', 'checked');
      const services = parseEvents(r.serviced ?? '', 'serviced');
      units.push({
        line: r.line,
        item: r.item,
        brand: r.brand || null,
        model: r.model || null,
        serialNumber: r.serial_number || null,
        marking: r.marking || null,
        manufacturedAt: r.manufactured ? parseDate(r.manufactured, 'manufactured', { allowPartial: true }) : null,
        purchasedAt: r.purchased ? parseDate(r.purchased, 'purchased', { allowPartial: true }) : null,
        status,
        opts: parseOpts(r.opts ?? ''),
        history: buildHistory(checks, services, parseNotes(r.notes ?? '')),
      });
    } catch (err) {
      errors.push({ line: r.line, message: err.message });
    }
  }
  return { units, errors };
}

/**
 * Inserts parsed units into `db` (a better-sqlite3 Database) in one
 * transaction. Every unit's item must exist (looked up by slug); unknown
 * items are reported as errors and nothing is inserted.
 *
 * `skipItemsWithUnits`: leave alone any item that already has units before
 * this import, so re-running the seed never duplicates them (units have no
 * natural key — serials repeat, since many are batch numbers).
 */
export function insertUnits(db, units, { skipItemsWithUnits = false } = {}) {
  const getItem = db.prepare('SELECT id FROM items WHERE slug = ?');
  const countUnits = db.prepare('SELECT count(*) AS n FROM units WHERE item_id = ?');
  const insertUnit = db.prepare(
    `INSERT INTO units (item_id, brand, model, marking, serial_number, manufactured_at, purchased_at, status, opts)
     VALUES (@itemId, @brand, @model, @marking, @serialNumber, @manufacturedAt, @purchasedAt, @status, @opts)`,
  );
  // Dated mid-morning Oslo time, a minute apart per entry so same-day
  // entries keep their order.
  const insertNote = db.prepare(
    `INSERT INTO messages (content, author_name, unit_id, created_at)
     VALUES (@content, @author, @unitId, unixepoch(@date, '+9 hours', '+' || @minute || ' minutes'))`,
  );

  const itemIds = new Map();
  const errors = [];
  for (const u of units) {
    if (itemIds.has(u.item)) continue;
    const item = getItem.get(u.item);
    if (!item) errors.push({ line: u.line, message: `no item with slug "${u.item}"` });
    itemIds.set(u.item, item?.id);
  }
  if (errors.length) return { inserted: 0, skipped: 0, notes: 0, errors };

  const skip = new Set(
    skipItemsWithUnits ? [...itemIds].filter(([, id]) => countUnits.get(id).n > 0).map(([slug]) => slug) : [],
  );

  let inserted = 0;
  let notes = 0;
  db.transaction(() => {
    for (const u of units) {
      if (skip.has(u.item)) continue;
      const { lastInsertRowid: unitId } = insertUnit.run({
        itemId: itemIds.get(u.item),
        brand: u.brand,
        model: u.model,
        marking: u.marking,
        serialNumber: u.serialNumber,
        manufacturedAt: u.manufacturedAt,
        purchasedAt: u.purchasedAt,
        status: u.status,
        opts: JSON.stringify(u.opts),
      });
      inserted++;
      u.history.forEach((h, minute) => {
        insertNote.run({ content: h.text, author: h.author ?? DEFAULT_AUTHOR, unitId, date: h.date, minute });
        notes++;
      });
    }
  })();

  const skipped = units.filter((u) => skip.has(u.item)).length;
  return { inserted, skipped, notes, errors };
}

export function formatErrors(file, errors) {
  return errors.map((e) => `${file}:${e.line}: ${e.message}`).join('\n');
}
