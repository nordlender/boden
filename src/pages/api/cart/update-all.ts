// "Update cart" on any editable cart page (cartView.ts, fetched): every
// `quantity_<itemId>` / `quantity_set_<setId>` field (CartLineRow.astro) is
// applied at once, and 0 removes the line. A line whose quantity hasn't
// changed is left alone, so an item or set that's since been archived
// can't block the rest of the update. Answers 204, or 400/404 with nothing
// changed.
//
// No auth check: the cart is anyone's own cookie; ordering
// (/api/orders/create) is what requires a signed-in member.

import type { APIRoute } from 'astro';
import { getCart, setCartQuantities } from '../../../lib/cart';
import { isCartEntryAvailable } from '../../../lib/cart-http';
import { variantKey, variantKind, variantRef, type VariantRef } from '../../../lib/variants';

export const POST: APIRoute = async ({ request, cookies }) => {
	const form = await request.formData();
	const current = new Map(getCart(cookies).entries.map((entry) => [variantKey(entry), entry.quantity]));
	const updates: { ref: VariantRef; quantity: number }[] = [];

	for (const [field, value] of form.entries()) {
		const update = parseQuantityField(field, value);
		if (update === null) continue;
		if (update === 'invalid') return new Response('Invalid item or quantity', { status: 400 });
		if (current.get(variantKey(update.ref)) !== update.quantity) updates.push(update);
	}

	for (const { ref, quantity } of updates) {
		if (quantity > 0 && !(await isCartEntryAvailable(ref))) {
			return new Response(variantKind(ref) === 'item' ? 'Item not available' : 'Set not available', { status: 404 });
		}
	}

	setCartQuantities(cookies, updates);
	return new Response(null, { status: 204 });
};

// One `quantity_<itemId>` / `quantity_set_<setId>` field: the update it asks
// for, 'invalid' for a bad id or quantity, or null for any other field.
function parseQuantityField(field: string, value: FormDataEntryValue): { ref: VariantRef; quantity: number } | 'invalid' | null {
	const match = /^quantity_(set_)?(\d+)$/.exec(field);
	if (!match) return null;
	const id = Number(match[2]);
	const quantity = Number(value);
	if (!Number.isSafeInteger(id) || id <= 0 || !Number.isSafeInteger(quantity)) return 'invalid';
	return { ref: variantRef(match[1] ? 'set' : 'item', id), quantity };
}
