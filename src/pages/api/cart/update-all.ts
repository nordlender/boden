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
import { isCartEntryAvailable } from '../../../lib/cart-http';
import { articleKey, articleKind, articleRef, type ArticleRef } from '../../../lib/articles';

export const POST: APIRoute = async ({ request, cookies }) => {
	const form = await request.formData();
	const current = new Map(getCart(cookies).entries.map((entry) => [articleKey(entry), entry.quantity]));
	const updates: { ref: ArticleRef; quantity: number }[] = [];

	for (const [field, value] of form.entries()) {
		const update = parseQuantityField(field, value);
		if (update === null) continue;
		if (update === 'invalid') return new Response('Invalid item or quantity', { status: 400 });
		if (current.get(articleKey(update.ref)) !== update.quantity) updates.push(update);
	}

	for (const { ref, quantity } of updates) {
		if (quantity > 0 && !(await isCartEntryAvailable(ref))) {
			return new Response(articleKind(ref) === 'item' ? 'Item not available' : 'Kit not available', { status: 404 });
		}
	}

	setCartQuantities(cookies, updates);
	return new Response(null, { status: 204 });
};

// One `quantity_<itemId>` / `quantity_kit_<kitId>` field: the update it asks
// for, 'invalid' for a bad id or quantity, or null for any other field.
function parseQuantityField(field: string, value: FormDataEntryValue): { ref: ArticleRef; quantity: number } | 'invalid' | null {
	const match = /^quantity_(kit_)?(\d+)$/.exec(field);
	if (!match) return null;
	const id = Number(match[2]);
	const quantity = Number(value);
	if (!Number.isSafeInteger(id) || id <= 0 || !Number.isSafeInteger(quantity)) return 'invalid';
	return { ref: articleRef(match[1] ? 'kit' : 'item', id), quantity };
}
