import { describe, expect, it } from 'vitest';
import { slugify, uniqueSlug } from '../slug';

describe('slugify', () => {
	it('joins alphanumeric runs with single dashes', () => {
		expect(slugify('  Edelrid Harness (M) ', 'x')).toBe('edelrid-harness-m');
		expect(slugify('--a__b--', 'x')).toBe('a-b');
	});

	it('spells out Norwegian letters instead of dropping them', () => {
		expect(slugify('Grønn sele', 'x')).toBe('gronn-sele');
		expect(slugify('Åre Ærfugl', 'x')).toBe('are-aerfugl');
		expect(slugify('ÆØÅ', 'x')).toBe('aeoa');
	});

	it('drops accents and spells out other non-ASCII letters', () => {
		expect(slugify('Café Crème', 'x')).toBe('cafe-creme');
		expect(slugify('Größe Ł', 'x')).toBe('grosse-l');
	});

	it('falls back when nothing alphanumeric is left', () => {
		expect(slugify('!!!', 'item')).toBe('item');
		expect(slugify('登山 🧗', 'set')).toBe('set');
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
