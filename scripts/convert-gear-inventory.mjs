#!/usr/bin/env node
// Converts the club's gear inventory spreadsheet export (one row per physical
// unit, columns: Brand, Model, Type, Serial number, Prod. year, Year of
// purchase, Size, Colour, Marking, Check up A, Check up B, …, Serviced A, …)
// into the unit import format (docs/unit-import.md), cleaning up the data on
// the way:
//
// - picks each unit's item (e.g. a DMM Dragon 2 size 1 → `dragon1`, a DMM
//   Aether → `aether`, a Black Diamond snapgate of unknown model →
//   `bd_snapgate`);
// - fixes spelling (Ocun → Ocún, Yelloe → Yellow, Dynema → Dyneema, …) and
//   normalises colours, markings and sizes;
// - turns "TOH, 25.04.24" check-up/service cells (YY.MM.DD) into
//   "2025-04-24 TOH";
// - makes colour part of the item, never a unit opt (an opt is only for a
//   unit that differs from its item's spec): carabiners, slings and
//   dogbones get an item per colour (`aether_purple`, `sling_60_white_red`);
//   a cam or nut's colour comes with its size, so the majority colour of a
//   size is that item's and a unit in another colour gets its own item
//   (`stopper12_green`).
//
// Prints every item with its unit count and colour, for the catalog.
//
// Usage: node scripts/convert-gear-inventory.mjs <inventory.csv> <out.csv>

import { readFileSync, writeFileSync } from 'node:fs';
import { parseCsvRecords, stringifyCsv } from './lib/csv.mjs';
import { withColour } from './lib/item-names.mjs';
import { UNIT_CSV_COLUMNS } from './lib/unit-import.mjs';

const [inFile, outFile] = process.argv.slice(2);
if (!inFile || !outFile) {
  console.error('Usage: node scripts/convert-gear-inventory.mjs <inventory.csv> <out.csv>');
  process.exit(2);
}

const BRANDS = { Ocun: 'Ocún', CT: 'Climbing Technology' };
const MODELS = {
  Magmum: 'Magnum',
  'Oval Carabiner': 'Oval',
  'Wild Wire': 'Wildwire',
  'Open sling': 'Open Sling',
  'Mission sling': 'Mission Sling',
  "St' Anneau": "St'Anneau",
  // Model names that only repeat the type.
  Dogbone: '',
};
const TYPES = { Spgate: 'Snapgate', 'HMS Locking': 'HMS Locker', 'Dynema sling': 'Dyneema sling' };

// Carabiners: one item per model ("brand|model" → item). One whose model
// isn't known gets an item per brand and gate type, e.g. `bd_snapgate`.
const CARABINER_ITEMS = {
  'DMM|Aether': 'aether',
  'DMM|PerfectO': 'perfecto',
  'Black Diamond|Litewire': 'litewire',
  'Black Diamond|Hotwire': 'hotwire',
  'Black Diamond|Oval': 'bd_oval',
  'Camp|Orbit Wire': 'orbitwire',
  'Edelrid|Mission Wire': 'missionwire',
  'Edelrid|Pure Wire': 'purewire',
  'Faders|Faders-Plus': 'fadersplus',
  'Grivel|B': 'grivel_b',
  'Ocún|Kestrel': 'kestrel',
  'Rock Empire|Swift': 'swift',
  'Wild Country|Wildwire': 'wildwire',
  'Petzl|Attache': 'attache',
  'Rock Empire|Magnum': 'magnum',
  'Rock Empire|Smart': 'smart',
};
const BRAND_KEYS = {
  'Black Diamond': 'bd',
  DMM: 'dmm',
  Mammut: 'mammut',
  Cassin: 'cassin',
  Trango: 'trango',
  Metolius: 'metolius',
  'Wild Country': 'wc',
  'Climbing Technology': 'ct',
};
const GATE_KEYS = { Wiregate: 'wiregate', Snapgate: 'snapgate', 'HMS Locker': 'hms' };

function carabinerItem(brand, model, type) {
  if (model) return CARABINER_ITEMS[`${brand}|${model}`];
  return BRAND_KEYS[brand] && `${BRAND_KEYS[brand]}_${GATE_KEYS[type]}`;
}
const COLOUR_WORDS = { yelloe: 'yellow', turqouise: 'turquoise' };

const titleCase = (s) => s.toLowerCase().replace(/(^|[\s/])(\p{L})/gu, (_, sep, c) => sep + c.toUpperCase());

function normColour(value) {
  if (!value) return '';
  return titleCase(
    value
      .split('/')
      .map((part) => COLOUR_WORDS[part.trim().toLowerCase()] ?? part.trim())
      .join('/'),
  );
}

// "Red and white tape." → "Red and white tape"
const normMarking = (value) => value.replace(/[.,\s]+$/, '');

// "60 com" → "60 cm"; returns the number of cm for lengths.
function lengthCm(size, line) {
  const m = size.match(/^(\d+)\s*c[o]?m$/);
  if (!m) throw new Error(`line ${line}: size "${size}" is not a length in cm`);
  return m[1];
}

// "0.75" → "075", "1" → "1", "0.1/0.2" → "01_02"
const sizeKey = (size) => size.replaceAll('.', '').replaceAll('/', '_');

// "TOH, 25.04.24" → "2025-04-24 TOH"
function normEvent(cell, line) {
  if (!cell) return null;
  const m = cell.match(/^([^,]+),\s*(\d{2})\.(\d{2})\.(\d{2})$/);
  if (!m) throw new Error(`line ${line}: check-up/service "${cell}" is not "INITIALS, YY.MM.DD"`);
  return `20${m[2]}-${m[3]}-${m[4]} ${m[1].trim()}`;
}

// Types whose colour comes with the size (each size has its own colour).
const SIZE_COLOURED_TYPES = new Set(['Cam', 'Cam, offset', 'Nut', 'Hex']);
// Types that come in several colours of the same size: an item per colour.
const COLOUR_ITEM_TYPES = new Set(['Wiregate', 'Snapgate', 'HMS Locker', 'Dogbone', 'Dyneema sling']);

function itemFor({ brand, model, type, size }, line) {
  const fail = () => {
    throw new Error(`line ${line}: no item for ${brand} ${model} ${type} ${size}`.replace(/\s+/g, ' '));
  };
  switch (type) {
    case 'Cam': {
      const prefix = { 'Dragon 2': 'dragon', 'Camalot C4': 'camalot', Comet: 'comet', Friend: 'friend' }[model];
      return prefix && size ? prefix + sizeKey(size) : fail();
    }
    case 'Cam, offset':
      return model === 'Camalot X4' ? `camalotx4_${sizeKey(size)}` : fail();
    case 'Nut': {
      const prefix = { Stopper: 'stopper', Wallnut: 'wallnut', Vector: 'vector', 'Super Rock': 'superrock' }[model];
      return prefix && size ? prefix + size : fail();
    }
    case 'Hex':
      return model === 'Rockcentric' && size ? `rockcentric${size}` : fail();
    case 'Wiregate':
    case 'Snapgate':
    case 'HMS Locker':
      return carabinerItem(brand, model, type) ?? fail();
    case 'Dogbone':
      return `dogbone_${lengthCm(size, line)}`;
    case 'Dyneema sling':
      return `sling_${lengthCm(size, line)}`;
    case 'Nut tool':
      return 'nuttool';
    default:
      return fail();
  }
}

const { header, records } = parseCsvRecords(readFileSync(inFile, 'utf8'));
const checkColumns = header.filter((h) => /^Check up\b/i.test(h));
const serviceColumns = header.filter((h) => /^Serviced\b/i.test(h));

const units = records.map((r) => {
  const line = r.line;
  const brand = BRANDS[r.Brand] ?? r.Brand;
  const model = r.Model in MODELS ? MODELS[r.Model] : r.Model;
  const type = TYPES[r.Type] ?? r.Type;
  // Pure Wire is an Edelrid carabiner; one row has it under Rock Empire.
  const fixedBrand = model === 'Pure Wire' ? 'Edelrid' : brand;
  const size = r.Size.replace(/\bcom$/, 'cm');
  const opts = {};

  const checked = checkColumns.map((c) => normEvent(r[c], line)).filter(Boolean);
  const serviced = serviceColumns.map((c) => normEvent(r[c], line)).filter(Boolean);

  let manufactured = '';
  const notes = [];
  if (/^\d{4}$/.test(r['Prod. year'])) manufactured = r['Prod. year'];
  else if (r['Prod. year']) {
    // e.g. "2005 - 2019": only a range is known, which a date can't hold and
    // which isn't a deviation from the item (an opt). It becomes a note by
    // whoever first checked or serviced the unit, on that day.
    const range = r['Prod. year'].replace(/\s*-\s*/, '–');
    const first = [...checked, ...serviced].sort()[0];
    if (!first) throw new Error(`line ${line}: production year range "${range}" but no check-up or service to date a note on`);
    const [date, author] = first.split(' ');
    notes.push(`${date}${author ? ` ${author}` : ''}: Manufactured ${range}, exact year unknown.`);
  }

  let purchased = r['Year of purchase'];
  const season = purchased.match(/^Spring (\d{4})$/);
  if (season) purchased = `${season[1]}-04`;
  else if (purchased && !/^\d{4}$/.test(purchased)) throw new Error(`line ${line}: purchase "${purchased}"`);

  // "Y2024" on slings is the production year stamp, not a serial.
  let serial = r['Serial number'];
  if (/^Y\d{4}$/.test(serial) && serial.slice(1) === r['Prod. year']) serial = '';

  return {
    line,
    type,
    colour: normColour(r.Colour),
    unit: {
      item: itemFor({ brand: fixedBrand, model, type, size }, line),
      brand: fixedBrand,
      model,
      serial_number: serial,
      marking: normMarking(r.Marking),
      manufactured,
      purchased,
      status: 'active',
      opts,
      checked: checked.join(' | '),
      serviced: serviced.join(' | '),
      notes: notes.join(' | '),
    },
  };
});

// Majority colour per sized item; a unit in another colour gets an item of
// its own.
const itemColours = new Map();
for (const u of units) {
  if (!SIZE_COLOURED_TYPES.has(u.type) || !u.colour) continue;
  const counts = itemColours.get(u.unit.item) ?? new Map();
  counts.set(u.colour, (counts.get(u.colour) ?? 0) + 1);
  itemColours.set(u.unit.item, counts);
}
const majority = new Map([...itemColours].map(([item, counts]) => [item, [...counts].sort((a, b) => b[1] - a[1])[0][0]]));

for (const u of units) {
  const sizeColour = majority.get(u.unit.item);
  if (COLOUR_ITEM_TYPES.has(u.type) || (sizeColour && u.colour && u.colour !== sizeColour)) {
    u.unit.item = withColour(u.unit.item, u.colour);
  }
  u.unit.opts = Object.entries(u.unit.opts)
    .map(([k, v]) => `${k}: ${v}`)
    .join(' | ');
}

writeFileSync(outFile, stringifyCsv(UNIT_CSV_COLUMNS, units.map((u) => u.unit)));

const perItem = new Map();
for (const u of units) {
  const entry = perItem.get(u.unit.item) ?? { n: 0, colour: majority.get(u.unit.item) ?? u.colour };
  entry.n += 1;
  perItem.set(u.unit.item, entry);
}
console.log(`Wrote ${units.length} units across ${perItem.size} items to ${outFile}.\n`);
for (const [item, { n, colour }] of [...perItem].sort()) {
  console.log(`${item.padEnd(26)} ${String(n).padStart(3)}  ${colour ?? ''}`);
}
