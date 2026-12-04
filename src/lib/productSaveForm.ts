// Parses the catalogue's product edit mode form (ProductEditor.astro) into
// one ProductSaveInput for productSave.ts's saveProduct. Kept apart from the
// database layer so it's unit tested on plain FormData.
//
// Field shape (everything is posted at once by the single Save):
//   details   title, status, description, categoryId, subcategoryId,
//             thumbnailImageUrl, linkLabel[] / linkUrl[]
//   columns   newKey[]                 attribute keys added in this edit
//             variantKey               the column members choose by ('' = none);
//                                      absent = leave as is
//   items     rowRef[] / rowName[]     "i<id>" an existing item, "n<k>" a new
//                                      row; a blank name means auto
//             cellRef[] / cellKey[] / cellValue[]
//   sets      setRef[] / setName[] / setLabel[]   "s<id>" or "n<k>"
//             compRef[] / compItem[] / compQty[]  each set's whole contents
import { parseProductForm } from './productForm';
import type { ProductInput } from './products';
import { isPositiveInteger } from './http';

export type RowRef = { kind: 'existing'; id: number } | { kind: 'new'; key: string };

export interface ItemRowInput {
	ref: RowRef;
	name: string;
	values: Map<string, string>;
}

export interface SetRowInput {
	ref: RowRef;
	name: string;
	label: string;
	components: { itemId: number; quantity: number }[];
}

export interface ProductSaveInput {
	details: Omit<ProductInput, 'attributeKeys' | 'variantAttributeKeys'>;
	newKeys: string[];
	// undefined: the form didn't say, keep the current variant.
	variantKey: string | null | undefined;
	items: ItemRowInput[];
	sets: SetRowInput[];
}

export type ParsedProductSave = { ok: true; input: ProductSaveInput } | { ok: false; error: string };

function strings(form: FormData, field: string): string[] {
	return form.getAll(field).filter((value): value is string => typeof value === 'string');
}

function parseRef(raw: string, existingPrefix: 'i' | 's'): RowRef | null {
	const match = /^([a-z])(\w+)$/.exec(raw.trim());
	if (!match) return null;
	const [, prefix, rest] = match;
	if (prefix === 'n') return { kind: 'new', key: rest };
	if (prefix !== existingPrefix) return null;
	const id = Number(rest);
	return isPositiveInteger(id) ? { kind: 'existing', id } : null;
}

const refKey = (ref: RowRef) => (ref.kind === 'existing' ? `e${ref.id}` : `n${ref.key}`);

export function parseProductSaveForm(form: FormData): ParsedProductSave {
	const details = parseProductForm(form);
	if (!details.ok) return details;
	// Columns and the variant come from newKey[] / variantKey below instead.
	const { title, description, categoryId, subcategoryId, status, thumbnailImageUrl, links } = details.input;
	const rest = { title, description, categoryId, subcategoryId, status, thumbnailImageUrl, links };

	const newKeys = [...new Set(strings(form, 'newKey[]').map((name) => name.trim()).filter(Boolean))];
	const variantKey = form.has('variantKey') ? strings(form, 'variantKey')[0]?.trim() || null : undefined;

	// Items: one entry per row, then cells attached by ref.
	const rowRefs = strings(form, 'rowRef[]');
	const rowNames = strings(form, 'rowName[]');
	const items = new Map<string, ItemRowInput>();
	for (const [index, raw] of rowRefs.entries()) {
		const ref = parseRef(raw, 'i');
		if (!ref) return { ok: false, error: 'Unknown item row' };
		items.set(refKey(ref), { ref, name: rowNames[index] ?? '', values: new Map() });
	}
	const cellRefs = strings(form, 'cellRef[]');
	const cellKeys = strings(form, 'cellKey[]');
	const cellValues = strings(form, 'cellValue[]');
	for (const [index, raw] of cellRefs.entries()) {
		const ref = parseRef(raw, 'i');
		const row = ref && items.get(refKey(ref));
		const key = cellKeys[index]?.trim();
		if (!row || !key) return { ok: false, error: 'A value has no row or column' };
		row.values.set(key, (cellValues[index] ?? '').trim());
	}

	// Sets: same shape, contents attached by ref.
	const setRefs = strings(form, 'setRef[]');
	const setNames = strings(form, 'setName[]');
	const setLabels = strings(form, 'setLabel[]');
	const sets = new Map<string, SetRowInput>();
	for (const [index, raw] of setRefs.entries()) {
		const ref = parseRef(raw, 's');
		if (!ref) return { ok: false, error: 'Unknown set row' };
		sets.set(refKey(ref), { ref, name: setNames[index] ?? '', label: (setLabels[index] ?? '').trim(), components: [] });
	}
	const compRefs = strings(form, 'compRef[]');
	const compItems = strings(form, 'compItem[]');
	const compQtys = strings(form, 'compQty[]');
	for (const [index, raw] of compRefs.entries()) {
		const ref = parseRef(raw, 's');
		const set = ref && sets.get(refKey(ref));
		const itemId = Number(compItems[index]);
		const quantity = Number(compQtys[index] ?? '1');
		if (!set || !isPositiveInteger(itemId)) return { ok: false, error: 'A set item is missing' };
		if (!isPositiveInteger(quantity)) return { ok: false, error: 'Quantities must be whole numbers above zero' };
		// The same item twice in one set is one row with the quantities added.
		const existing = set.components.find((component) => component.itemId === itemId);
		if (existing) existing.quantity += quantity;
		else set.components.push({ itemId, quantity });
	}

	if (items.size > 0 && sets.size > 0) return { ok: false, error: 'A product holds items or sets, not both' };

	return { ok: true, input: { details: rest, newKeys, variantKey, items: [...items.values()], sets: [...sets.values()] } };
}
