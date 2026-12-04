import { describe, it, expect } from 'vitest';
import { requiredRole, matchesPrefix, isApiRoute } from '../prefixes';

describe('matchesPrefix', () => {
  it.each([
    ['/admin', '/admin', 'an exact prefix'],
    ['/api/wizard/items', '/api/wizard', 'a nested wizard write route'],
    ['/api/products/[id]/update', '/api/products', 'a nested product write route'],
  ])('matches %s against %s (%s)', (route, prefix) => {
    expect(matchesPrefix(route, prefix)).toBe(true);
  });

  it('does not match a route that merely shares the prefix string without a boundary', () => {
    expect(matchesPrefix('/api/wizardry', '/api/wizard')).toBe(false);
  });
});

describe('requiredRole', () => {
  // One real route per ROUTE_RULES entry (written out, not derived from the
  // table, so a rule changed by mistake fails here).
  it.each([
    ['/admin', 'admin'],
    ['/admin/items', 'admin'],
    ['/api/wizard/items', 'admin'],
    ['/api/products/create', 'admin'],
    ['/api/products/[id]/update', 'admin'],
    ['/api/admin/pickup-days', 'admin'],
    ['/api/admin/images', 'admin'],
    // Moderators may add/delete messages (#225); pin/unpin stay admin-only.
    ['/api/messages/pin', 'admin'],
    ['/api/messages/unpin', 'admin'],
    ['/moderator', 'moderator'],
    ['/moderator/orders/[id]', 'moderator'],
    ['/api/moderator/retrieve', 'moderator'],
    ['/api/messages/add', 'moderator'],
    ['/api/messages/delete', 'moderator'],
    ['/checkout/confirm', 'member'],
    ['/orders', 'member'],
    ['/orders/[code]', 'member'],
    ['/reservation/confirm', 'member'],
    ['/api/reservation/availability', 'member'],
    ['/api/orders', 'member'],
  ] as const)('%s requires %s', (route, role) => {
    expect(requiredRole(route)).toBe(role);
  });

  it.each(['/', '/catalogue', '/products/[slug]', '/api/wizardry', '/api/cart/add', '/administrator'])('%s is public', (route) => {
    expect(requiredRole(route)).toBeNull();
  });
});

describe('isApiRoute', () => {
  it('identifies API routes', () => {
    expect(isApiRoute('/api/wizard/items')).toBe(true);
  });

  it('does not treat page routes as API routes', () => {
    expect(isApiRoute('/admin')).toBe(false);
    expect(isApiRoute('/reservation')).toBe(false);
  });
});
