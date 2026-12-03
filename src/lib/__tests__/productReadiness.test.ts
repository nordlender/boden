import { describe, it, expect } from 'vitest';
import { listingIssues, type ReadinessInput } from '../productReadiness';

const complete: ReadinessInput = {
	thumbnailImageUrl: '/uploads/harness.webp',
	description: 'A comfortable all-round harness.',
	categoryId: 1,
	keys: [
		{ name: 'Size', isVariant: true },
		{ name: 'Color', isVariant: false },
	],
	items: [
		{ attributes: [{ key: 'Size', value: 'S' }, { key: 'Color', value: 'Red' }] },
		{ attributes: [{ key: 'Size', value: 'L' }, { key: 'Color', value: 'Red' }] },
	],
	setCount: 0,
};

const kinds = (input: ReadinessInput) => listingIssues(input).map((issue) => issue.kind);

describe('listingIssues', () => {
	it('finds nothing wrong with a complete listing', () => {
		expect(listingIssues(complete)).toEqual([]);
	});

	it('flags missing photo, description and category', () => {
		expect(kinds({ ...complete, thumbnailImageUrl: ' ', description: null, categoryId: null })).toEqual(['no_photo', 'no_description', 'no_category']);
	});

	it('flags a product with nothing under it, but not one that only holds sets', () => {
		expect(kinds({ ...complete, keys: [], items: [] })).toEqual(['empty']);
		expect(kinds({ ...complete, keys: [], items: [], setCount: 2 })).toEqual([]);
	});

	it('asks for a template when items have no keys, and a variant when several items share one', () => {
		expect(kinds({ ...complete, keys: [] })).toEqual(['no_template']);
		expect(kinds({ ...complete, keys: complete.keys.map((key) => ({ ...key, isVariant: false })) })).toEqual(['no_variant']);
	});

	it('does not ask for a variant on a single-item product', () => {
		const single = { ...complete, keys: [{ name: 'Size', isVariant: false }], items: [{ attributes: [{ key: 'Size', value: 'M' }] }] };
		expect(listingIssues(single)).toEqual([]);
	});

	it('counts blank cells, including keys with no stored value', () => {
		const issues = listingIssues({ ...complete, items: [{ attributes: [{ key: 'Size', value: 'S' }, { key: 'Color', value: '' }] }, { attributes: [{ key: 'Size', value: 'L' }] }] });
		expect(issues.map((issue) => issue.label)).toEqual(['2 blank values']);
	});

	it('flags variant values that repeat', () => {
		const repeated = { ...complete, items: [complete.items[0], complete.items[0]] };
		expect(kinds(repeated)).toEqual(['variant_repeats']);
	});
});
