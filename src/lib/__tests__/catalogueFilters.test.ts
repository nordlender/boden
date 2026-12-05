import { describe, expect, it, vi } from 'vitest';

// The filters are pure; only the module's other exports touch the database.
vi.mock('../../db/client', () => ({ db: {} }));

const { matchesProductFilters, readCategoryFilter, readStatusFilter } = await import('../catalogue');

const url = (query: string) => new URL(`http://localhost/admin/products${query}`);
const product = { categoryId: 1, subcategoryId: 10, status: 'published' as const };

describe('readCategoryFilter', () => {
	it('reads a category or a sub-category', () => {
		expect(readCategoryFilter(url('?cat=c3'))).toEqual({ kind: 'category', id: 3 });
		expect(readCategoryFilter(url('?cat=s12'))).toEqual({ kind: 'subcategory', id: 12 });
	});

	it('ignores anything else', () => {
		expect(readCategoryFilter(url(''))).toBeNull();
		expect(readCategoryFilter(url('?cat=3'))).toBeNull();
		expect(readCategoryFilter(url('?cat=x3'))).toBeNull();
		expect(readCategoryFilter(url('?cat=c'))).toBeNull();
	});
});

describe('readStatusFilter', () => {
	it('reads published and hidden, nothing else', () => {
		expect(readStatusFilter(url('?status=published'))).toBe('published');
		expect(readStatusFilter(url('?status=hidden'))).toBe('hidden');
		expect(readStatusFilter(url('?status=draft'))).toBeNull();
		expect(readStatusFilter(url(''))).toBeNull();
	});
});

describe('matchesProductFilters', () => {
	it('passes everything without filters', () => {
		expect(matchesProductFilters(product, null, null)).toBe(true);
	});

	it('filters by status', () => {
		expect(matchesProductFilters(product, null, 'published')).toBe(true);
		expect(matchesProductFilters(product, null, 'hidden')).toBe(false);
	});

	it('filters by category or sub-category', () => {
		expect(matchesProductFilters(product, { kind: 'category', id: 1 }, null)).toBe(true);
		expect(matchesProductFilters(product, { kind: 'category', id: 2 }, null)).toBe(false);
		expect(matchesProductFilters(product, { kind: 'subcategory', id: 10 }, null)).toBe(true);
		expect(matchesProductFilters(product, { kind: 'subcategory', id: 11 }, null)).toBe(false);
	});

	it('leaves out uncategorised products under a category filter', () => {
		const loose = { categoryId: null, subcategoryId: null, status: 'hidden' as const };
		expect(matchesProductFilters(loose, { kind: 'category', id: 1 }, null)).toBe(false);
		expect(matchesProductFilters(loose, null, 'hidden')).toBe(true);
	});

	it('combines both', () => {
		expect(matchesProductFilters(product, { kind: 'category', id: 1 }, 'published')).toBe(true);
		expect(matchesProductFilters(product, { kind: 'category', id: 1 }, 'hidden')).toBe(false);
	});
});
