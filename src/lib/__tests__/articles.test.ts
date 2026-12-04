import { describe, expect, it } from 'vitest';
import { articleKey, articleKind, articleRef, type ArticleEntry } from '../articles';

describe('articleKey', () => {
	it('keeps an item and a kit sharing an id apart', () => {
		expect(articleKey({ itemId: 1 })).toBe('item:1');
		expect(articleKey({ kitId: 1 })).toBe('kit:1');
	});

	it('gives the same key from a ref or a kind and id', () => {
		expect(articleKey('item', 7)).toBe(articleKey({ itemId: 7 }));
		expect(articleKey('kit', 7)).toBe(articleKey({ kitId: 7 }));
	});
});

describe('articleRef / articleKind', () => {
	it('round-trip a kind and id', () => {
		expect(articleRef('item', 3)).toEqual({ itemId: 3 });
		expect(articleRef('kit', 3)).toEqual({ kitId: 3 });
		expect(articleKind({ itemId: 3 })).toBe('item');
		const kitLine: ArticleEntry = { kitId: 3, quantity: 2 };
		expect(articleKind(kitLine)).toBe('kit');
	});
});
