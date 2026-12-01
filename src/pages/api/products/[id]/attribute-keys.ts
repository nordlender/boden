export const prerender = false;

// Also gated by src/middleware/prefixes.ts's ROUTE_RULES ('/api/products').
// The product page's attributes matrix: "Add key" posts one or more
// attributeKey[] names here. Additive only, like the product form.

import type { APIRoute } from 'astro';
import { addProductAttributeKeys, getProductForEdit } from '../../../../lib/products';
import { isPositiveInteger, requireAdmin, safeRedirectTarget } from '../../../../lib/http';

export const POST: APIRoute = async ({ request, redirect, locals, url, params }) => {
	const forbidden = requireAdmin(locals);
	if (forbidden) return forbidden;

	const id = Number(params.id);
	if (!isPositiveInteger(id)) return new Response('Invalid product id', { status: 400 });
	if (!(await getProductForEdit(id))) return new Response('Product not found', { status: 404 });

	const form = await request.formData();
	const names = form
		.getAll('attributeKey[]')
		.filter((value): value is string => typeof value === 'string')
		.map((name) => name.trim())
		.filter(Boolean);
	if (names.length === 0) return new Response('Name the attribute key', { status: 400 });

	await addProductAttributeKeys(id, names);
	return redirect(safeRedirectTarget(form, url.origin, `/admin/products/${id}`));
};
