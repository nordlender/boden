import { describe, expect, it } from 'vitest';
import { formatAttributePairs, formatAttributes } from '../attributes';

const attributes = [
	{ key: 'Color', value: 'Green' },
	{ key: 'Size', value: 'M' },
];

describe('formatAttributes', () => {
	it('joins the bare values', () => {
		expect(formatAttributes(attributes)).toBe('Green / M');
	});
});

describe('formatAttributePairs', () => {
	it('labels each value with its option', () => {
		expect(formatAttributePairs(attributes)).toBe('Color: Green, Size: M');
	});

	it('is empty for no attributes', () => {
		expect(formatAttributePairs([])).toBe('');
	});
});
