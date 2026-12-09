// "Update cart" on any editable cart page (cartView.ts, fetched): every
// `quantity_<itemId>` / `quantity_kit_<kitId>` field (CartLineRow.astro) is
// applied at once, and 0 removes the line. A line whose quantity hasn't
// changed is left alone, so an item or kit that's since been archived
// can't block the rest of the update. Answers 204, or 400/404 with nothing
// changed.
//
// No auth check: the cart is anyone's own cookie; ordering
// (/api/orders/create) is what requires a signed-in member.

import type { APIRoute } from 'astro';
import { getCart, setCartQuantities } from '../../../lib/cart';
import { entryKey } from '../../../lib/cartEntries';
import { cartEntryRef, isCartEntryAvailable, type CartEntryKind } from '../../../lib/cart-http';

export const POST: APIRoute = async ({ request, cookies }) => {
	const form = await request.formData();
	const current = new Map(getCart(cookies).entries.map((entry) => [entryKey(entry), entry.quantity]));
	const updates: { kind: CartEntryKind; id: number; quantity: number }[] = [];

	for (const [field, value] of form.entries()) {
		const update = parseQuantityField(field, value);
		if (update === null) continue;
		if (update === 'invalid') return new Response('Invalid item or quantity', { status: 400 });
		const { kind, id, quantity } = update;
		if (current.get(entryKey(cartEntryRef(kind, id))) !== quantity) updates.push(update);
	}

	for (const { kind, id, quantity } of updates) {
		if (quantity > 0 && !(await isCartEntryAvailable(kind, id))) {
			return new Response(kind === 'item' ? 'Item not available' : 'Kit not available', { status: 404 });
		}
	}

	setCartQuantities(
		cookies,
		updates.map(({ kind, id, quantity }) => ({ ref: cartEntryRef(kind, id), quantity })),
	);
	return new Response(null, { status: 204 });
};

// One `quantity_<itemId>` / `quantity_kit_<kitId>` field: the update it asks
// for, 'invalid' for a bad id or quantity, or null for any other field.
function parseQuantityField(field: string, value: FormDataEntryValue): { kind: CartEntryKind; id: number; quantity: number } | 'invalid' | null {
	const match = /^quantity_(kit_)?(\d+)$/.exec(field);
	if (!match) return null;
	const id = Number(match[2]);
	const quantity = Number(value);
	if (!Number.isSafeInteger(id) || id <= 0 || !Number.isSafeInteger(quantity)) return 'invalid';
	return { kind: match[1] ? 'kit' : 'item', id, quantity };
}
