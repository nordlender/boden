#!/usr/bin/env node
// Dev-only: downloads the example catalog's product photos into
// public/product/. The photos belong to their manufacturers and retailers,
// so they aren't committed: scripts/seed-data/product-photos.csv lists each
// file with the URL it comes from and the sha256 of the image there, and
// this script fetches whichever are missing and converts each to a square,
// white-padded webp (at most 1000 px), the shape the shop's product cards
// expect.
//
// Safety, since it downloads from the internet into the served public/ dir:
// - runs only in dev mode, never with NODE_ENV=production (lib/dev-mode.mjs);
// - refuses the whole list if any row is invalid: a file name that isn't a
//   plain slug, a source that isn't https on an allowed host, a malformed
//   hash (lib/product-photos.mjs);
// - follows redirects itself, only to allowed hosts;
// - accepts only an image/* response of at most 15 MB whose bytes match the
//   listed sha256, so a changed URL or a swapped image is rejected;
// - always re-encodes to webp, so nothing from the source is served as is.
//
// Needs sharp, which Astro installs as an optional dependency for its image
// service; if it's missing, `npm install --no-save sharp`.
//
// Usage: node scripts/fetch-product-photos.mjs [--force]
//   --force  download every photo again, even ones already there.
// Exits 1 if any photo failed (a source can move or go away); the others are
// still written, and the shop just shows no photo for the failed ones.

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireDevMode } from './lib/dev-mode.mjs';
import { parsePhotoList, sourceRefusal } from './lib/product-photos.mjs';

requireDevMode('fetch-product-photos');

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const listFile = path.join(scriptDir, 'seed-data', 'product-photos.csv');
const outDir = path.resolve(scriptDir, '..', 'public', 'product');
const force = process.argv.includes('--force');

const MAX_BYTES = 15 * 1024 * 1024;
const MAX_REDIRECTS = 3;
// Largest image sharp will decode (about 7000 × 7000), against decompression
// bombs.
const MAX_INPUT_PIXELS = 50_000_000;

const { photos, errors } = parsePhotoList(readFileSync(listFile, 'utf8'));
if (errors.length) {
  for (const { line, message } of errors) console.error(`${path.relative(process.cwd(), listFile)}:${line}: ${message}`);
  console.error('Fix the photo list first; nothing was downloaded.');
  process.exit(1);
}

let sharp;
try {
  sharp = (await import('sharp')).default;
} catch {
  console.error('sharp is not installed (it comes with Astro as an optional dependency). Run `npm install --no-save sharp`.');
  process.exit(1);
}

mkdirSync(outDir, { recursive: true });

// Fetches `url`, following redirects only to allowed hosts.
async function fetchAllowed(url) {
  let current = url;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const refusal = sourceRefusal(current);
    if (refusal) throw new Error(`${current} ${refusal}`);
    const res = await fetch(current, { redirect: 'manual', signal: AbortSignal.timeout(30_000) });
    if (res.status < 300 || res.status >= 400) return res;
    const location = res.headers.get('location');
    if (!location) throw new Error(`HTTP ${res.status} without a location`);
    current = new URL(location, current).href;
  }
  throw new Error(`more than ${MAX_REDIRECTS} redirects`);
}

// The response body, refusing anything that isn't an image or is too big.
async function readImage(res) {
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const type = res.headers.get('content-type') ?? '';
  if (!type.startsWith('image/')) throw new Error(`served ${type || 'no content type'}, not an image`);
  if (Number(res.headers.get('content-length')) > MAX_BYTES) throw new Error('larger than 15 MB');
  const chunks = [];
  let size = 0;
  for await (const chunk of res.body) {
    size += chunk.length;
    if (size > MAX_BYTES) throw new Error('larger than 15 MB');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

// Trims the white border, then centres the photo on a white square with 4%
// margin each side.
async function toSquareWebp(buf, outFile) {
  const { data, info } = await sharp(buf, { limitInputPixels: MAX_INPUT_PIXELS })
    .flatten({ background: '#ffffff' })
    .trim({ background: '#ffffff', threshold: 10 })
    .toBuffer({ resolveWithObject: true });
  const side = Math.min(1000, Math.round(Math.max(info.width, info.height) * 1.08));
  const inner = Math.round(side / 1.08);
  const photo = await sharp(data).resize(inner, inner, { fit: 'inside' }).toBuffer({ resolveWithObject: true });
  await sharp({ create: { width: side, height: side, channels: 3, background: '#ffffff' } })
    .composite([
      {
        input: photo.data,
        left: Math.round((side - photo.info.width) / 2),
        top: Math.round((side - photo.info.height) / 2),
      },
    ])
    .webp({ quality: 82 })
    .toFile(outFile);
}

let fetched = 0;
let present = 0;
const failed = [];
for (const { file, source, sha256 } of photos) {
  const outFile = path.join(outDir, `${file}.webp`);
  // Belt and braces: the slug check already keeps this inside outDir.
  if (path.dirname(outFile) !== outDir) throw new Error(`${file} would be written outside ${outDir}`);
  if (!force && existsSync(outFile)) {
    present += 1;
    continue;
  }
  try {
    const buf = await readImage(await fetchAllowed(source));
    const actual = createHash('sha256').update(buf).digest('hex');
    if (actual !== sha256) throw new Error(`the image there has changed (sha256 ${actual}, listed ${sha256})`);
    await toSquareWebp(buf, outFile);
    fetched += 1;
  } catch (err) {
    failed.push(file);
    console.error(`Could not fetch ${file} from ${source}: ${err.message}`);
  }
}

console.log(
  `Product photos: ${fetched} downloaded, ${present} already there` + (failed.length ? `, ${failed.length} failed.` : '.'),
);
if (failed.length) process.exit(1);
