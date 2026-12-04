import { describe, it, expect } from 'vitest';
import { blockingIssues, listingIssues, workIssues, type ReadinessInput } from '../productReadiness';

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
	sets: [],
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
		expect(kinds({ ...complete, keys: [], items: [], sets: [{ label: 'S', componentCount: 2 }, { label: 'M', componentCount: 2 }] })).toEqual([]);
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

	it('flags empty sets and sets members cannot tell apart', () => {
		const base = { ...complete, keys: [], items: [] };
		expect(kinds({ ...base, sets: [{ label: 'S', componentCount: 0 }] })).toEqual(['set_empty']);
		expect(kinds({ ...base, sets: [{ label: 'S', componentCount: 1 }, { label: null, componentCount: 1 }] })).toEqual(['set_label_missing']);
		expect(kinds({ ...base, sets: [{ label: 'S', componentCount: 1 }, { label: 'S', componentCount: 1 }] })).toEqual(['set_label_repeats']);
		// One set needs no label: there's nothing to pick between.
		expect(kinds({ ...base, sets: [{ label: null, componentCount: 1 }] })).toEqual([]);
	});

	it('marks structural problems as blocking and unfinished details as not', () => {
		const issues = listingIssues({ ...complete, description: null, items: [complete.items[0], complete.items[0]] });
		expect(blockingIssues(issues).map((issue) => issue.kind)).toEqual(['variant_repeats']);
		expect(issues.find((issue) => issue.kind === 'no_description')?.blocking).toBe(false);
	});

	it('only blocks a missing template when there are several items to tell apart', () => {
		expect(listingIssues({ ...complete, keys: [] })[0]).toMatchObject({ kind: 'no_template', blocking: true });
		expect(listingIssues({ ...complete, keys: [], items: [{ attributes: [] }] })[0]).toMatchObject({ kind: 'no_template', blocking: false });
	});
});

describe('workIssues', () => {
	const issues = listingIssues({ ...complete, description: null, items: [complete.items[0], complete.items[0]] });

	it('counts only blocking issues while a product is unpublished', () => {
		expect(workIssues(issues, 'hidden').map((issue) => issue.kind)).toEqual(['variant_repeats']);
	});

	it('counts everything once members can see it', () => {
		expect(workIssues(issues, 'published').map((issue) => issue.kind)).toEqual(['variant_repeats', 'no_description']);
	});
});
