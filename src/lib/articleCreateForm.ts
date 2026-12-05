// Shared by Add item and Add kit (/api/wizard/items, /api/wizard/kits): the
// optional "Assign to product" choice, which is an existing product's id,
// "new" with a title to create one on the spot, or nothing.
import { createProduct } from './products';
import { isPositiveInteger } from './http';

export type ProductChoice = { kind: 'none' } | { kind: 'existing'; id: number } | { kind: 'new'; title: string } | { kind: 'invalid' };

export function readProductChoice(form: FormData): ProductChoice {
	const raw = form.get('productId');
	if (typeof raw !== 'string' || raw.trim() === '') return { kind: 'none' };
	if (raw === 'new') {
		const title = form.get('newProductTitle');
		return typeof title === 'string' && title.trim() ? { kind: 'new', title: title.trim() } : { kind: 'invalid' };
	}
	const id = Number(raw);
	return isPositiveInteger(id) ? { kind: 'existing', id } : { kind: 'invalid' };
}

// The product id to create under: a new product is made first (Unpublished).
export async function resolveProductChoice(choice: ProductChoice): Promise<number | null> {
	if (choice.kind === 'existing') return choice.id;
	if (choice.kind === 'new') return createProduct({ title: choice.title, status: 'hidden', links: [], attributeKeys: [] });
	return null;
}

export function formText(form: FormData, field: string): string {
	const value = form.get(field);
	return typeof value === 'string' ? value.trim() : '';
}
