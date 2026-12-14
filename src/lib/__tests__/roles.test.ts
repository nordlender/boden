import { describe, expect, it } from 'vitest';
import { hasRole, isRole } from '../roles';

describe('isRole', () => {
  it.each(['admin', 'board', 'moderator', 'member'])('accepts %s', (r) => {
    expect(isRole(r)).toBe(true);
  });

  it.each([undefined, null, '', 'superuser', 'toString', 3])('rejects %s', (r) => {
    expect(isRole(r)).toBe(false);
  });
});

describe('navbar staff links', () => {
  // Navbar.astro: Admin needs admin, Moderator needs moderator.
  it.each([
    ['admin', true, true],
    ['board', false, true],
    ['moderator', false, true],
    ['member', false, false],
  ] as const)('%s sees Admin=%s Moderator=%s', (role, admin, moderator) => {
    expect(hasRole(role, 'admin')).toBe(admin);
    expect(hasRole(role, 'moderator')).toBe(moderator);
  });
});
