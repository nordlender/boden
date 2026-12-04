import { describe, it, expect } from 'vitest';
import { hasRole, type Role } from '../auth';

// Every (role, minimum) pair: a role passes exactly when it ranks at or above
// the minimum in member < moderator < board < admin.
const ROLES: Role[] = ['member', 'moderator', 'board', 'admin'];
const PAIRS = ROLES.flatMap((role, roleRank) => ROLES.map((min, minRank) => [role, min, roleRank >= minRank] as const));

describe('hasRole', () => {
  it.each(PAIRS)('%s meets minimum %s: %s', (role, min, expected) => {
    expect(hasRole(role, min)).toBe(expected);
  });

  it('rejects a missing role, even for the lowest minimum', () => {
    expect(hasRole(undefined, 'member')).toBe(false);
    expect(hasRole(null, 'member')).toBe(false);
  });
});
