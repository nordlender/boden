export const prerender = false;

// Also gated by src/middleware/prefixes.ts's ROUTE_RULES ('/api/products'),
// but that's defense-in-depth — keep this inline check too (see prefixes.ts).

import { updateProduct, getProductForEdit } from '../../../../lib/products';
import { isPositiveInteger, safeRedirectTarget, withRole } from '../../../../lib/http';
import { parseProductForm } from '../../../../lib/productForm';
import { saveOr400 } from '../../../../lib/productHttp';

export const POST = withRole('admin', async ({ request, redirect, url, params }) => {
	const id = Number(params.id);
	if (!isPositiveInteger(id)) {
		return new Response('Invalid product id', { status: 400 });
	}

	const existing = await getProductForEdit(id);
	if (!existing) {
		return new Response('Product not found', { status: 404 });
	}

	const form = await request.formData();
	const parsed = parseProductForm(form);
	if (!parsed.ok) {
		return new Response(parsed.error, { status: 400 });
	}

	const failed = await saveOr400(() => updateProduct(id, parsed.input));
	if (failed instanceof Response) return failed;
	return redirect(safeRedirectTarget(form, url.origin, `/admin/products/${id}/edit`));
});
