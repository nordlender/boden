// The example catalog's photo list (scripts/seed-data/product-photos.csv):
// one row per photo, `file,source,sha256`. Validated strictly, because
// fetch-product-photos.mjs downloads from these URLs and writes into
// public/product/:
//
// - `file` is a plain slug (`dmm-aether-purple`), so a row can't write
//   outside public/product/ or over another kind of file;
// - `source` is an https URL on one of ALLOWED_HOSTS, the shops and
//   manufacturers the photos came from. Adding a site means adding it here,
//   which shows up in review;
// - `sha256` is the hash of the bytes the source served when the photo was
//   picked. A download that doesn't match (the URL was changed, or the site
//   now serves something else) is rejected.

import { parseCsvRecords } from './csv.mjs';

export const PHOTO_LIST_COLUMNS = ['file', 'source', 'sha256'];

export const ALLOWED_HOSTS = new Set([
  'cdn.myshoptet.com',
  'dmmwales.com',
  'hownot2.com',
  'oberalp.imgix.net',
  'shopapi.edelrid.com',
  'vpgno.b-cdn.net',
  'www.fjellsport.no',
  'www.lasportivausa.com',
  'www.ocun.com',
  'www.petzl.com',
  'www.rockempire.cz',
  'www.scarpa.co.uk',
  'www.singingrock.com',
]);

const FILE_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SHA256_RE = /^[0-9a-f]{64}$/;

/** Why `url` may not be downloaded from, or null if it may. */
export function sourceRefusal(url) {
  let u;
  try {
    u = new URL(url);
  } catch {
    return 'is not a URL';
  }
  if (u.protocol !== 'https:') return 'is not https';
  if (u.username || u.password) return 'carries credentials';
  if (u.port) return 'names a port';
  if (!ALLOWED_HOSTS.has(u.hostname)) return `is on ${u.hostname}, which isn't an allowed photo source`;
  return null;
}

/**
 * Parses and validates the photo list. Returns every problem as `errors`
 * ({ line, message }); `photos` holds only the rows that passed.
 */
export function parsePhotoList(text) {
  const { header, records } = parseCsvRecords(text);
  if (header.join(',') !== PHOTO_LIST_COLUMNS.join(',')) {
    return { photos: [], errors: [{ line: 1, message: `header must be "${PHOTO_LIST_COLUMNS.join(',')}"` }] };
  }
  const photos = [];
  const errors = [];
  const seen = new Set();
  for (const { line, file, source, sha256 } of records) {
    const problems = [];
    if (!FILE_RE.test(file)) problems.push(`file "${file}" is not a lowercase slug (letters, digits, single dashes)`);
    else if (seen.has(file)) problems.push(`file "${file}" is listed twice`);
    const refusal = sourceRefusal(source);
    if (refusal) problems.push(`source ${refusal}`);
    if (!SHA256_RE.test(sha256)) problems.push('sha256 is not 64 lowercase hex digits');
    seen.add(file);
    if (problems.length) errors.push(...problems.map((message) => ({ line, message })));
    else photos.push({ file, source, sha256 });
  }
  return { photos, errors };
}
