import { describe, it, expect } from 'vitest';
import { parseProductSaveForm } from '../productSaveForm';

function form(entries: [string, string][]): FormData {
	const data = new FormData();
	for (const [key, value] of entries) data.append(key, value);
	return data;
}

const details: [string, string][] = [
	['title', 'Climbing Harness'],
	['status', 'published'],
];

describe('parseProductSaveForm', () => {
	it('collects rows, their cells, new columns and the variant', () => {
		const parsed = parseProductSaveForm(
			form([
				...details,
				['newKey[]', ' Color '],
				['variantKey', 'Size'],
				['rowRef[]', 'i4'],
				['rowName[]', ''],
				['rowRef[]', 'n1'],
				['rowName[]', 'spare'],
				['cellRef[]', 'i4'],
				['cellKey[]', 'Size'],
				['cellValue[]', ' M '],
				['cellRef[]', 'n1'],
				['cellKey[]', 'Size'],
				['cellValue[]', 'L'],
			]),
		);
		expect(parsed.ok).toBe(true);
		if (!parsed.ok) return;
		expect(parsed.input.newKeys).toEqual(['Color']);
		expect(parsed.input.variantKey).toBe('Size');
		expect(parsed.input.details).toMatchObject({ title: 'Climbing Harness', status: 'published' });
		expect(parsed.input.items).toEqual([
			{ ref: { kind: 'existing', id: 4 }, name: '', values: new Map([['Size', 'M']]) },
			{ ref: { kind: 'new', key: '1' }, name: 'spare', values: new Map([['Size', 'L']]) },
		]);
	});

	it('reads an empty variant as none, and a missing one as "leave it"', () => {
		const none = parseProductSaveForm(form([...details, ['variantKey', '']]));
		const absent = parseProductSaveForm(form(details));
		expect(none.ok && none.input.variantKey).toBeNull();
		expect(absent.ok && absent.input.variantKey).toBeUndefined();
	});

	it('collects kits with their contents, adding up repeated items', () => {
		const parsed = parseProductSaveForm(
			form([
				...details,
				['kitRef[]', 's7'],
				['kitName[]', ''],
				['kitLabel[]', ' M '],
				['compRef[]', 's7'],
				['compItem[]', '3'],
				['compQty[]', '1'],
				['compRef[]', 's7'],
				['compItem[]', '3'],
				['compQty[]', '2'],
			]),
		);
		expect(parsed.ok && parsed.input.kits).toEqual([
			{ ref: { kind: 'existing', id: 7 }, name: '', label: 'M', includeComponentPhotos: false, components: [{ itemId: 3, quantity: 3 }] },
		]);
	});

	it('turns component photos on only for the kits whose box was ticked', () => {
		const parsed = parseProductSaveForm(
			form([
				...details,
				['kitRef[]', 's7'],
				['kitName[]', ''],
				['kitLabel[]', 'S'],
				['kitRef[]', 'n1'],
				['kitName[]', ''],
				['kitLabel[]', 'M'],
				['kitRef[]', 's8'],
				['kitName[]', ''],
				['kitLabel[]', 'L'],
				['kitComponentPhotos[]', 's7'],
				['kitComponentPhotos[]', 'n1'],
			]),
		);
		expect(parsed.ok && parsed.input.kits.map((kit) => kit.includeComponentPhotos)).toEqual([true, true, false]);
	});

	it('refuses bad refs, orphan cells, bad quantities and a mix of items and kits', () => {
		expect(parseProductSaveForm(form([...details, ['rowRef[]', 's4'], ['rowName[]', '']])).ok).toBe(false);
		expect(parseProductSaveForm(form([...details, ['cellRef[]', 'i9'], ['cellKey[]', 'Size'], ['cellValue[]', 'M']])).ok).toBe(false);
		expect(
			parseProductSaveForm(form([...details, ['kitRef[]', 'n1'], ['kitName[]', ''], ['kitLabel[]', ''], ['compRef[]', 'n1'], ['compItem[]', '3'], ['compQty[]', '0']])).ok,
		).toBe(false);
		expect(
			parseProductSaveForm(form([...details, ['rowRef[]', 'i1'], ['rowName[]', ''], ['kitRef[]', 's1'], ['kitName[]', ''], ['kitLabel[]', '']])).ok,
		).toBe(false);
	});

	it('refuses two new columns with one name', () => {
		expect(parseProductSaveForm(form([...details, ['newKey[]', 'Color'], ['newKey[]', 'color ']])).ok).toBe(false);
	});

	it('still requires a title', () => {
		expect(parseProductSaveForm(form([['title', ' ']])).ok).toBe(false);
	});
});
