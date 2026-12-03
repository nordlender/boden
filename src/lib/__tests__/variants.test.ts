import { describe, expect, it } from 'vitest';
import { variantKey, variantKind, variantRef, type VariantEntry } from '../variants';

describe('variantKey', () => {
	it('keeps an item and a set sharing an id apart', () => {
		expect(variantKey({ itemId: 1 })).toBe('item:1');
		expect(variantKey({ setId: 1 })).toBe('set:1');
	});

	it('gives the same key from a ref or a kind and id', () => {
		expect(variantKey('item', 7)).toBe(variantKey({ itemId: 7 }));
		expect(variantKey('set', 7)).toBe(variantKey({ setId: 7 }));
	});
});

describe('variantRef / variantKind', () => {
	it('round-trip a kind and id', () => {
		expect(variantRef('item', 3)).toEqual({ itemId: 3 });
		expect(variantRef('set', 3)).toEqual({ setId: 3 });
		expect(variantKind({ itemId: 3 })).toBe('item');
		const setLine: VariantEntry = { setId: 3, quantity: 2 };
		expect(variantKind(setLine)).toBe('set');
	});
});
