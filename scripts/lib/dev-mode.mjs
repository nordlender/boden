// Guard for dev-only scripts: they refuse to run unless dev mode is on, the
// same switch that turns on dev mode in the app (src/lib/devMode.ts) and that
// dev-setup.sh checks. Read the way Astro reads it: an exported DEV_MODE wins
// over the one in .env. NODE_ENV=production always refuses, whatever
// DEV_MODE says, so a production shell can't run these by accident.

import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

/** Why dev-only scripts may not run here, or null if they may. */
export function devModeRefusal(env = process.env, envFile = path.join(rootDir, '.env')) {
  if (env.NODE_ENV === 'production') return 'NODE_ENV is production';
  let devMode = env.DEV_MODE;
  if (devMode === undefined && existsSync(envFile)) devMode = parseEnv(readFileSync(envFile, 'utf8')).DEV_MODE;
  if (devMode?.trim() !== 'true') return 'dev mode is off (DEV_MODE=true is not set in .env or the environment)';
  return null;
}

/** Exits the process unless dev mode is on. Call first thing in a dev-only script. */
export function requireDevMode(scriptName) {
  const refusal = devModeRefusal();
  if (refusal) {
    console.error(`${scriptName} is dev-only and won't run: ${refusal}. See README's "Dev mode".`);
    process.exit(1);
  }
}
