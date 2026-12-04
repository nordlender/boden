import { describe, it, expect } from 'vitest';
import { autoVariantName, isAutoName, normalizeName, resolveVariantName } from '../variantNames';

describe('variantNames', () => {
	it('lowercases and joins words with single hyphens, dropping symbols and whitespace', () => {
		expect(normalizeName('  Climbing Harness — Red,  M ')).toBe('climbing-harness-red-m');
		expect(normalizeName('Dragon Cam #00')).toBe('dragon-cam-00');
		expect(normalizeName('!!!')).toBe('');
	});

	it('keeps Norwegian letters', () => {
		expect(normalizeName('Blå Sele')).toBe('blå-sele');
	});

	it('derives from product title and variant value, or the title alone', () => {
		expect(autoVariantName('Climbing Harness', 'M')).toBe('climbing-harness-m');
		expect(autoVariantName('Climbing Harness', '')).toBe('climbing-harness');
		expect(autoVariantName(null, 'M')).toBe('');
	});

	it('recognises a name that is still auto', () => {
		expect(isAutoName('climbing-harness-m', 'Climbing Harness', 'M')).toBe(true);
		expect(isAutoName('spare-harness', 'Climbing Harness', 'M')).toBe(false);
		expect(isAutoName('anything', null, null)).toBe(false);
	});

	it('uses a typed name when there is one, auto otherwise', () => {
		expect(resolveVariantName('Spare Harness', 'Climbing Harness', 'M')).toBe('spare-harness');
		expect(resolveVariantName('  ', 'Climbing Harness', 'M')).toBe('climbing-harness-m');
	});
});
