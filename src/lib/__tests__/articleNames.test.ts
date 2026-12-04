import { describe, it, expect } from 'vitest';
import { autoArticleName, isAutoName, normalizeName, resolveArticleName } from '../articleNames';

describe('articleNames', () => {
	it('lowercases and joins words with single hyphens, dropping symbols and whitespace', () => {
		expect(normalizeName('  Climbing Harness — Red,  M ')).toBe('climbing-harness-red-m');
		expect(normalizeName('Dragon Cam #00')).toBe('dragon-cam-00');
		expect(normalizeName('!!!')).toBe('');
	});

	it('keeps Norwegian letters', () => {
		expect(normalizeName('Blå Sele')).toBe('blå-sele');
	});

	it('derives from product title and variant value, or the title alone', () => {
		expect(autoArticleName('Climbing Harness', 'M')).toBe('climbing-harness-m');
		expect(autoArticleName('Climbing Harness', '')).toBe('climbing-harness');
		expect(autoArticleName(null, 'M')).toBe('');
	});

	it('recognises a name that is still auto', () => {
		expect(isAutoName('climbing-harness-m', 'Climbing Harness', 'M')).toBe(true);
		expect(isAutoName('spare-harness', 'Climbing Harness', 'M')).toBe(false);
		expect(isAutoName('anything', null, null)).toBe(false);
	});

	it('uses a typed name when there is one, auto otherwise', () => {
		expect(resolveArticleName('Spare Harness', 'Climbing Harness', 'M')).toBe('spare-harness');
		expect(resolveArticleName('  ', 'Climbing Harness', 'M')).toBe('climbing-harness-m');
	});
});
