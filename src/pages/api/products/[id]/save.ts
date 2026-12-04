export const prerender = false;

// The catalogue's product edit mode (ProductEditor.astro) saves through here:
// details, columns, variant, rows, names and set contents in one go
// (lib/productSave.ts). Back to the list afterwards; if publishing was
// refused (a blocking issue remains), back into edit mode with a notice so
// the admin sees what's left.
// Also gated by src/middleware/prefixes.ts's ROUTE_RULES ('/api/products').

import type { APIRoute } from 'astro';
import { parseIdParam, requireAdmin } from '../../../../lib/http';
import { parseProductSaveForm } from '../../../../lib/productSaveForm';
import { saveProduct } from '../../../../lib/productSave';

export const POST: APIRoute = async ({ request, redirect, locals, params }) => {
	const forbidden = requireAdmin(locals);
	if (forbidden) return forbidden;

	const id = parseIdParam(params.id);
	if (id === null) return new Response('Invalid product id', { status: 400 });

	const parsed = parseProductSaveForm(await request.formData());
	if (!parsed.ok) return new Response(parsed.error, { status: 400 });

	const result = await saveProduct(id, parsed.input);
	if (!result.ok) return new Response(result.error, { status: 400 });

	if (result.blocked.length > 0) return redirect(`/admin/products?edit=${id}&notice=publish_blocked#product-${id}`);
	return redirect(`/admin/products#product-${id}`);
};
