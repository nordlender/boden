export const prerender = false;

// Also gated by src/middleware/prefixes.ts's ROUTE_RULES ('/api/products').
// The product page's attributes matrix: itemId[] / key[] / value[] are
// parallel repeatable fields, one triple per changed cell (the page
// disables unchanged cells so only edits are sent).

import type { APIRoute } from 'astro';
import { setAttributeGrid } from '../../../../lib/wizard';
import { isPositiveInteger, requireAdmin, safeRedirectTarget } from '../../../../lib/http';

export const POST: APIRoute = async ({ request, redirect, locals, url, params }) => {
	const forbidden = requireAdmin(locals);
	if (forbidden) return forbidden;

	const id = Number(params.id);
	if (!isPositiveInteger(id)) return new Response('Invalid product id', { status: 400 });

	const form = await request.formData();
	const strings = (field: string) => form.getAll(field).map((value) => (typeof value === 'string' ? value : ''));
	const itemIds = strings('itemId[]').map(Number);
	const keys = strings('key[]');
	const values = strings('value[]');
	if (itemIds.length !== keys.length || keys.length !== values.length || !itemIds.every(isPositiveInteger)) {
		return new Response('Malformed attribute cells', { status: 400 });
	}

	const result = await setAttributeGrid(
		id,
		itemIds.map((itemId, index) => ({ itemId, key: keys[index], value: values[index] })),
	);
	if (!result.ok) {
		return new Response(result.error === 'not_on_product' ? 'An item is not on this product' : 'Unknown attribute key', { status: 400 });
	}
	return redirect(safeRedirectTarget(form, url.origin, `/admin/products/${id}`));
};
