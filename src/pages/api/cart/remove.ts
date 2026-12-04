// See ../add.ts for why no auth check happens here.

import type { APIRoute } from 'astro';
import { removeFromCart } from '../../../lib/cart';
import { parseCartEntryKind } from '../../../lib/cart-http';
import { articleRef } from '../../../lib/articles';

export const POST: APIRoute = async ({ request, cookies, redirect }) => {
	const form = await request.formData();
	const rawItemId = form.get('itemId');
	const rawKitId = form.get('kitId');

	const kind = parseCartEntryKind(rawItemId, rawKitId);
	if (!kind) {
		return new Response('Missing item or kit', { status: 400 });
	}

	const id = Number(kind === 'item' ? rawItemId : rawKitId);
	if (!Number.isInteger(id) || id <= 0) {
		return new Response(kind === 'item' ? 'Invalid item' : 'Invalid kit', { status: 400 });
	}

	removeFromCart(cookies, articleRef(kind, id));
	return redirect('/reservation');
};
