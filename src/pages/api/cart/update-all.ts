// Bulk counterpart of ./update.ts for the cart sidebar's single "Update cart"
// button: every `quantity_<itemId>` / `quantity_kit_<kitId>` field is applied
// at once, and 0 removes the line. Same availability rules as update.ts,
// except a line whose quantity hasn't changed is left alone — so an item or
// kit that's since been archived can't block the rest of the update.

import type { APIRoute } from 'astro';
import { getCart, updateCartQuantity } from '../../../lib/cart';
import { isCartEntryAvailable } from '../../../lib/cart-http';
import { articleKey, articleKind, articleRef, type ArticleRef } from '../../../lib/articles';

export const POST: APIRoute = async ({ request, cookies, redirect }) => {
	const form = await request.formData();
	const current = new Map(getCart(cookies).map((entry) => [articleKey(entry), entry.quantity]));
	const updates: { ref: ArticleRef; quantity: number }[] = [];

	for (const [field, value] of form.entries()) {
		const match = /^quantity_(kit_)?(\d+)$/.exec(field);
		if (!match) continue;
		const id = Number(match[2]);
		const quantity = Number(value);
		if (!Number.isInteger(id) || id <= 0 || !Number.isInteger(quantity)) {
			return new Response('Invalid item or quantity', { status: 400 });
		}
		const ref = articleRef(match[1] ? 'kit' : 'item', id);
		if (current.get(articleKey(ref)) !== quantity) updates.push({ ref, quantity });
	}

	for (const { ref, quantity } of updates) {
		if (quantity > 0 && !(await isCartEntryAvailable(ref))) {
			return new Response(articleKind(ref) === 'item' ? 'Item not available' : 'Kit not available', { status: 404 });
		}
	}

	for (const { ref, quantity } of updates) updateCartQuantity(cookies, ref, quantity);
	return redirect('/reservation');
};
