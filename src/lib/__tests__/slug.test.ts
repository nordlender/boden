import { describe, expect, it } from 'vitest';
import { slugify, uniqueSlug } from '../slug';

describe('slugify', () => {
	it('joins alphanumeric runs with single dashes', () => {
		expect(slugify('  Edelrid Harness (M) ', 'x')).toBe('edelrid-harness-m');
		expect(slugify('--a__b--', 'x')).toBe('a-b');
	});

	it('falls back when nothing alphanumeric is left', () => {
		expect(slugify('!!!', 'item')).toBe('item');
		expect(slugify('æøå', 'set')).toBe('set');
	});
});

describe('uniqueSlug', () => {
	it('returns the base when it is free', () => {
		expect(uniqueSlug('rope', () => false)).toBe('rope');
	});

	it('suffixes -2, -3, … until free', () => {
		const taken = new Set(['rope', 'rope-2']);
		expect(uniqueSlug('rope', (s) => taken.has(s))).toBe('rope-3');
	});
});
