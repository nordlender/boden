import { describe, expect, it } from 'vitest';
import { consequenceLines, nameList } from '../consequenceText';

describe('nameList', () => {
	it('joins names in plain English and shortens long lists', () => {
		expect(nameList([])).toBe('');
		expect(nameList(['a'])).toBe('a');
		expect(nameList(['a', 'b'])).toBe('a and b');
		expect(nameList(['a', 'b', 'c'])).toBe('a, b and c');
		expect(nameList(['a', 'b', 'c', 'd', 'e'])).toBe('a, b, c and 2 more');
	});
});

describe('consequenceLines', () => {
	it('says nothing when nothing else changes', () => {
		expect(consequenceLines({ kits: [], unpublished: [] }, 'item', 1)).toEqual([]);
	});

	it('names the kits a deleted item leaves, the ones left empty, and products unpublished', () => {
		expect(
			consequenceLines(
				{ kits: [{ name: 'rope-kit-m', left: 0 }, { name: 'rope-kit-l', left: 2 }], unpublished: [{ title: 'Rope Kits', reasons: ['A kit is empty'] }] },
				'item',
				1,
			),
		).toEqual([
			'This item is part of 2 kits: rope-kit-m and rope-kit-l. Deleting it removes it from them.',
			'rope-kit-m will be empty.',
			'Rope Kits will be unpublished: A kit is empty.',
		]);
	});

	it('speaks of several items and a single kit', () => {
		expect(consequenceLines({ kits: [{ name: 'k', left: 1 }], unpublished: [] }, 'item', 3)).toEqual(['These items are part of a kit: k. Deleting them removes them from it.']);
	});

	it('only reports unpublishing for kits and Set product', () => {
		expect(consequenceLines({ kits: [], unpublished: [{ title: 'Harness', reasons: ['Nothing to rent'] }] }, 'kit', 2)).toEqual(['Harness will be unpublished: Nothing to rent.']);
	});
});
