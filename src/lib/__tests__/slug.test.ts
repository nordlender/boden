import { describe, expect, it } from 'vitest';
import { slugify, uniqueSlug } from '../slug';

describe('slugify', () => {
	it.each([
		// Alphanumeric runs joined with single dashes
		['  Edelrid Harness (M) ', 'edelrid-harness-m'],
		['--a__b--', 'a-b'],
		// Norwegian letters spelled out, not dropped
		['Grønn sele', 'gronn-sele'],
		['Åre Ærfugl', 'are-aerfugl'],
		['ÆØÅ', 'aeoa'],
		// Accents dropped, other non-ASCII letters spelled out
		['Café Crème', 'cafe-creme'],
		['Größe Ł', 'grosse-l'],
		// Nothing alphanumeric left: the fallback
		['!!!', 'fallback'],
		['登山 🧗', 'fallback'],
	])('%j → %s', (input, expected) => {
		expect(slugify(input, 'fallback')).toBe(expected);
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
