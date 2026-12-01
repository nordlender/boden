export const prerender = false;

// Also gated by src/middleware/prefixes.ts's ROUTE_RULES ('/api/products').
// The product page's attributes matrix: a column head's "Make variant"
// posts that key's name here; an empty name clears the variant.

import type { APIRoute } from 'astro';
import { getProductForEdit, setProductVariantKey } from '../../../../lib/products';
import { isPositiveInteger, requireAdmin, safeRedirectTarget } from '../../../../lib/http';

export const POST: APIRoute = async ({ request, redirect, locals, url, params }) => {
	const forbidden = requireAdmin(locals);
	if (forbidden) return forbidden;

	const id = Number(params.id);
	if (!isPositiveInteger(id)) return new Response('Invalid product id', { status: 400 });
	const product = await getProductForEdit(id);
	if (!product) return new Response('Product not found', { status: 404 });

	const form = await request.formData();
	const raw = form.get('variantAttributeKey');
	const name = typeof raw === 'string' ? raw.trim() : '';
	if (name && !product.attributeKeys.some((key) => key.name === name)) {
		return new Response('Unknown attribute key', { status: 400 });
	}

	await setProductVariantKey(id, name || null);
	return redirect(safeRedirectTarget(form, url.origin, `/admin/products/${id}`));
};
