// Role hierarchy, split out of ./auth.ts so client-side scripts (the navbar's
// role-gated links, see components/nav/UserMenuLinks.astro) can import it
// without pulling in @auth/core/jwt or the server-only role allowlists.
export type Role = 'admin' | 'board' | 'moderator' | 'member';

// Role hierarchy is member < moderator < board < admin. Every "is this user
// at least X" check must go through hasRole() rather than comparing roles
// directly, so higher roles are never accidentally excluded.
export const ROLE_RANK: Record<Role, number> = {
  member: 0,
  moderator: 1,
  board: 2,
  admin: 3,
};

export function isRole(value: unknown): value is Role {
  return typeof value === 'string' && Object.hasOwn(ROLE_RANK, value);
}

export function hasRole(role: Role | undefined | null, min: Role): boolean {
  return role != null && ROLE_RANK[role] >= ROLE_RANK[min];
}
