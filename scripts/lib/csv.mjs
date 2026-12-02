// Minimal RFC 4180 CSV reader/writer for the dev scripts (no dependency):
// comma-separated, fields optionally wrapped in double quotes, "" inside a
// quoted field is a literal quote, quoted fields may span lines. A leading
// UTF-8 BOM (what spreadsheet exports often start with) is dropped.

/** Parses CSV text into an array of rows, each an array of strings. */
export function parseCsv(text) {
  const src = text.startsWith('﻿') ? text.slice(1) : text;
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (inQuotes) {
      if (c === '"' && src[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') {
        inQuotes = false;
      } else {
        field += c;
      }
    } else if (c === '"') {
      inQuotes = true;
    } else if (c === ',') {
      row.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += c;
    }
  }
  if (inQuotes) throw new Error('CSV ends inside a quoted field');
  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

/**
 * Parses CSV text with a header row into objects keyed by header name.
 * Each record carries its 1-based source line as `line` (for error
 * messages), counting the header as line 1. Fully blank rows are skipped.
 */
export function parseCsvRecords(text) {
  const [header, ...rows] = parseCsv(text);
  if (!header) return { header: [], records: [] };
  const names = header.map((h) => h.trim());
  const records = [];
  rows.forEach((cells, i) => {
    if (cells.every((c) => c.trim() === '')) return;
    const record = { line: i + 2 };
    names.forEach((name, j) => {
      record[name] = (cells[j] ?? '').trim();
    });
    records.push(record);
  });
  return { header: names, records };
}

function quote(value) {
  const s = value == null ? '' : String(value);
  return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
}

/** Serialises `records` (objects) as CSV with the given column order. */
export function stringifyCsv(columns, records) {
  const lines = [columns.map(quote).join(',')];
  for (const r of records) lines.push(columns.map((c) => quote(r[c])).join(','));
  return lines.join('\n') + '\n';
}
