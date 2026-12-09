// "Add to cart" on a product page (VariantPicker.astro's form). No auth
// check: anyone can fill a cart (it's their own cookie); ordering
// (/api/orders/create) is what requires a signed-in member.

import type { APIRoute } from 'astro';
import { addToCart } from '../../../lib/cart';
import { isCartEntryAvailable, parseCartEntryKind } from '../../../lib/cart-http';
import { articleRef } from '../../../lib/articles';
import { isPositiveInteger, safeRedirectTarget } from '../../../lib/http';

export const POST: APIRoute = async ({ request, cookies, redirect, url: requestUrl }) => {
	const form = await request.formData();
	// A product's variant picker (VariantPicker.astro) submits exactly one of
	// these, toggling which hidden input is enabled as the selected variant
	// changes between an item and a kit.
	const rawItemId = form.get('itemId');
	const rawKitId = form.get('kitId');
	// The product page's quantity is a hidden input driven by its +/- stepper
	// (VariantPicker.astro), always carrying a valid value from real use — but
	// that's client-side only, so an empty/tampered value is still handled
	// here rather than trusted.
	const rawQuantity = form.get('quantity');
	const quantity = rawQuantity === null || rawQuantity === '' ? 1 : Number(rawQuantity);

	if (!isPositiveInteger(quantity)) {
		return new Response('Invalid quantity', { status: 400 });
	}

	const kind = parseCartEntryKind(rawItemId, rawKitId);
	if (!kind) {
		return new Response('Missing item or kit', { status: 400 });
	}

	const id = Number(kind === 'item' ? rawItemId : rawKitId);
	if (!isPositiveInteger(id)) {
		return new Response(kind === 'item' ? 'Invalid item' : 'Invalid kit', { status: 400 });
	}

	const ref = articleRef(kind, id);

	// A shopper can only ever reach this from a rendered product page, so an
	// id that doesn't resolve to a live, published-product row means a
	// stale/tampered request, not a normal flow to redirect through.
	if (!(await isCartEntryAvailable(ref))) {
		return new Response(kind === 'item' ? 'Item not available' : 'Kit not available', { status: 404 });
	}

	addToCart(cookies, { ...ref, quantity });

	const target = safeRedirectTarget(form, requestUrl.origin, '/');
	// Read by CartSidebar.astro's script to auto-open the sidebar after the
	// redirect lands, then stripped from the URL — see that component. Parsed
	// as a URL (against a dummy base, since target is always relative) so the
	// marker lands in the query string even when target has a #fragment.
	const url = new URL(target, 'https://internal');
	url.searchParams.set('cartOpen', '1');
	return redirect(`${url.pathname}${url.search}${url.hash}`);
};
