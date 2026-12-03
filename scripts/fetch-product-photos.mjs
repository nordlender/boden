#!/usr/bin/env node
// Dev-only: downloads the example catalog's product photos into
// public/product/. The photos belong to their manufacturers and retailers,
// so they aren't committed: scripts/seed-data/product-photos.csv lists each
// file with the URL it comes from, and this script fetches whichever are
// missing and converts each to a square, white-padded webp (at most
// 1000 px), the shape the shop's product cards expect.
//
// Needs sharp, which Astro installs as an optional dependency for its image
// service; if it's missing, `npm install --no-save sharp`.
//
// Usage: node scripts/fetch-product-photos.mjs [--force]
//   --force  download every photo again, even ones already there.
// Exits 1 if any photo failed (a source can move or go away); the others are
// still written, and the shop just shows no photo for the failed ones.

import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseCsvRecords } from './lib/csv.mjs';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.resolve(scriptDir, '..', 'public', 'product');
const force = process.argv.includes('--force');

let sharp;
try {
  sharp = (await import('sharp')).default;
} catch {
  console.error('sharp is not installed (it comes with Astro as an optional dependency). Run `npm install --no-save sharp`.');
  process.exit(1);
}

const { records } = parseCsvRecords(readFileSync(path.join(scriptDir, 'seed-data', 'product-photos.csv'), 'utf8'));
mkdirSync(outDir, { recursive: true });

// Trims the white border, then centres the photo on a white square with 4%
// margin each side.
async function toSquareWebp(buf, outFile) {
  const { data, info } = await sharp(buf)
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
for (const { file, source } of records) {
  const outFile = path.join(outDir, `${file}.webp`);
  if (!force && existsSync(outFile)) {
    present += 1;
    continue;
  }
  try {
    const res = await fetch(source, { signal: AbortSignal.timeout(30_000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    await toSquareWebp(Buffer.from(await res.arrayBuffer()), outFile);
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
