import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { devModeRefusal } from '../dev-mode.mjs';

function envFile(content) {
  const file = path.join(mkdtempSync(path.join(tmpdir(), 'dev-mode-')), '.env');
  writeFileSync(file, content);
  return file;
}
const noEnvFile = path.join(tmpdir(), 'no-such-dir', '.env');

describe('devModeRefusal', () => {
  it('allows DEV_MODE=true from the environment', () => {
    expect(devModeRefusal({ DEV_MODE: 'true' }, noEnvFile)).toBeNull();
  });

  it('allows DEV_MODE=true from .env', () => {
    expect(devModeRefusal({}, envFile('AUTH_SECRET=x\nDEV_MODE="true"\n'))).toBeNull();
  });

  it('lets an exported DEV_MODE win over .env', () => {
    expect(devModeRefusal({ DEV_MODE: 'false' }, envFile('DEV_MODE=true\n'))).toContain('dev mode is off');
  });

  it('refuses in production even with dev mode on', () => {
    expect(devModeRefusal({ NODE_ENV: 'production', DEV_MODE: 'true' }, envFile('DEV_MODE=true\n'))).toContain('production');
  });

  it.each([
    ['no .env and nothing exported', {}, noEnvFile],
    ['DEV_MODE missing from .env', {}, envFile('AUTH_SECRET=x\n')],
    ['DEV_MODE=1', { DEV_MODE: '1' }, noEnvFile],
    ['DEV_MODE=TRUE', { DEV_MODE: 'TRUE' }, noEnvFile],
  ])('refuses with %s', (_, env, file) => {
    expect(devModeRefusal(env, file)).toContain('dev mode is off');
  });
});
