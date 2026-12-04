export const prerender = false;

// Add → Product: just a title. The product starts Unpublished, and the
// catalogue opens on it (#product-<id>) so the admin can add items or sets
// to it, or press Edit.
// Also gated by src/middleware/prefixes.ts's ROUTE_RULES ('/api/products'),
// but that's defense-in-depth — keep this inline check too (see prefixes.ts).

import type { APIRoute } from 'astro';
import { createProduct } from '../../../lib/products';
import { requireAdmin } from '../../../lib/http';
import { saveOr400 } from '../../../lib/productHttp';

export const POST: APIRoute = async ({ request, redirect, locals }) => {
	const forbidden = requireAdmin(locals);
	if (forbidden) return forbidden;

	const form = await request.formData();
	const title = form.get('title');
	if (typeof title !== 'string' || !title.trim()) return new Response('Product name is required', { status: 400 });

	const id = await saveOr400(() => createProduct({ title: title.trim(), status: 'hidden', links: [], attributeKeys: [] }));
	if (id instanceof Response) return id;
	return redirect(`/admin/products?open=${id}#product-${id}`);
};
