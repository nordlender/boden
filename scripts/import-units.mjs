#!/usr/bin/env node
// Imports units from a CSV file (format: docs/unit-import.md) into the local
// db. The items they belong to must already exist. Validates the whole file
// first and inserts nothing if any row is wrong.
//
// Append-only: every row becomes a new unit, so importing the same file
// twice duplicates its units. Use --dry-run to check a file first.
//
// Usage: node scripts/import-units.mjs <file.csv> [--dry-run]

import Database from 'better-sqlite3';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { formatErrors, insertUnits, parseUnitsCsv } from './lib/unit-import.mjs';

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const file = args.find((a) => !a.startsWith('--'));
if (!file) {
  console.error('Usage: node scripts/import-units.mjs <file.csv> [--dry-run]');
  process.exit(2);
}

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// Must match drizzle.config.ts's dbCredentials.url.
const dbPath = path.join(rootDir, 'data', 'rental.db');
if (!existsSync(dbPath)) {
  console.error(`No db found at ${dbPath}. Run \`npx drizzle-kit migrate\` first.`);
  process.exit(1);
}

const { units, errors } = parseUnitsCsv(readFileSync(file, 'utf8'));
if (errors.length) {
  console.error(formatErrors(file, errors));
  process.exit(1);
}

const db = new Database(dbPath);
db.pragma('foreign_keys = ON');
// A dry run inserts inside a transaction it then rolls back, so it checks
// the items exist too, not only the file's syntax.
let result;
try {
  db.exec('BEGIN');
  result = insertUnits(db, units);
} finally {
  db.exec(dryRun || result?.errors.length ? 'ROLLBACK' : 'COMMIT');
  db.close();
}

if (result.errors.length) {
  console.error(formatErrors(file, result.errors));
  process.exit(1);
}
console.log(`${dryRun ? 'Dry run: would import' : 'Imported'} ${result.inserted} units with ${result.notes} notes from ${file}.`);
