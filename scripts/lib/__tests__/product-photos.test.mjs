import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parsePhotoList, sourceRefusal } from '../product-photos.mjs';

const listFile = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../seed-data/product-photos.csv');
const HASH = 'a'.repeat(64);
const list = (...rows) => ['file,source,sha256', ...rows].join('\n') + '\n';

describe('product-photos.csv', () => {
  // The guard that matters in review: a bad row fails CI before it's merged.
  it('is valid as committed', () => {
    const { photos, errors } = parsePhotoList(readFileSync(listFile, 'utf8'));
    expect(errors).toEqual([]);
    expect(photos.length).toBeGreaterThan(0);
  });
});

describe('parsePhotoList', () => {
  it('accepts a plain row', () => {
    const { photos, errors } = parsePhotoList(list(`dmm-aether-purple,https://hownot2.com/a.webp,${HASH}`));
    expect(errors).toEqual([]);
    expect(photos).toEqual([{ file: 'dmm-aether-purple', source: 'https://hownot2.com/a.webp', sha256: HASH }]);
  });

  it.each([
    ['../../src/pages/index', 'not a lowercase slug'],
    ['sub/dir', 'not a lowercase slug'],
    ['Upper', 'not a lowercase slug'],
    ['x.webp', 'not a lowercase slug'],
    ['', 'not a lowercase slug'],
  ])('rejects the file name %j', (file, message) => {
    const { photos, errors } = parsePhotoList(list(`${file},https://hownot2.com/a.webp,${HASH}`));
    expect(photos).toEqual([]);
    expect(errors[0].message).toContain(message);
  });

  it('rejects a file listed twice', () => {
    const { errors } = parsePhotoList(list(`a,https://hownot2.com/1.webp,${HASH}`, `a,https://hownot2.com/2.webp,${HASH}`));
    expect(errors).toEqual([{ line: 3, message: 'file "a" is listed twice' }]);
  });

  it.each(['', 'abc', 'A'.repeat(64), 'a'.repeat(63)])('rejects the hash %j', (sha256) => {
    expect(parsePhotoList(list(`a,https://hownot2.com/a.webp,${sha256}`)).errors[0].message).toContain('sha256');
  });

  it('rejects a list with another header', () => {
    expect(parsePhotoList('file,source\na,https://hownot2.com/a.webp\n').errors[0].message).toContain('header');
  });
});

describe('sourceRefusal', () => {
  it('allows https on a listed host', () => {
    expect(sourceRefusal('https://www.singingrock.com/data/katalog/big/K00/K0043OX.jpg')).toBeNull();
  });

  it.each([
    ['http://hownot2.com/a.webp', 'not https'],
    ['https://evil.example/a.webp', "isn't an allowed photo source"],
    ['https://hownot2.com.evil.example/a.webp', "isn't an allowed photo source"],
    ['https://user:pw@hownot2.com/a.webp', 'credentials'],
    ['https://hownot2.com:8443/a.webp', 'port'],
    ['file:///etc/passwd', 'not https'],
    ['not a url', 'not a URL'],
  ])('refuses %s', (url, message) => {
    expect(sourceRefusal(url)).toContain(message);
  });
});
