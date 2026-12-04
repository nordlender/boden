export const prerender = false;

// The catalogue's product edit mode (ProductEditor.astro) saves through here:
// details, columns, variant, rows, names and kit contents in one go
// (lib/productSave.ts). Lands back on the list as the admin left it
// (`redirectTo`: its search and filter), at this product. If publishing was
// refused (a blocking issue remains), or the save was (?error=<code>, e.g.
// an item moved in another tab), back into edit mode to see why.
// Also gated by src/middleware/prefixes.ts's ROUTE_RULES ('/api/products').

import type { APIRoute } from 'astro';
import { parseIdParam, requireAdmin, safeRedirectTarget } from '../../../../lib/http';
import { parseProductSaveForm } from '../../../../lib/productSaveForm';
import { saveProduct } from '../../../../lib/productSave';

export const POST: APIRoute = async ({ request, redirect, locals, params, url }) => {
	const forbidden = requireAdmin(locals);
	if (forbidden) return forbidden;

	const id = parseIdParam(params.id);
	if (id === null) return new Response('Invalid product id', { status: 400 });

	const form = await request.formData();
	const back = new URL(safeRedirectTarget(form, url.origin, '/admin/products'), url.origin);
	for (const param of ['edit', 'notice', 'error', 'open']) back.searchParams.delete(param);
	back.hash = `product-${id}`;
	const editAgain = (param: string, value: string) => {
		back.searchParams.set('edit', String(id));
		back.searchParams.set(param, value);
		return redirect(back.pathname + back.search + back.hash);
	};

	const parsed = parseProductSaveForm(form);
	// A missing title is the one thing a normal edit can send wrong; anything
	// else is a malformed post.
	if (!parsed.ok) return parsed.error === 'Product title is required' ? editAgain('error', 'no_title') : new Response(parsed.error, { status: 400 });

	const result = await saveProduct(id, parsed.input);
	if (!result.ok) return editAgain('error', result.code);
	if (result.blocked.length > 0) return editAgain('notice', 'publish_blocked');
	return redirect(back.pathname + back.search + back.hash);
};
