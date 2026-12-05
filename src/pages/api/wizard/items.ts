// Add → Item. An optional product (an existing one, or "new" with a title to
// create it Unpublished on the spot) and its variant value; a blank name is
// then derived from the two (lib/articleNames.ts). Lands on the item's
// product in the catalogue, or on "Needs a product" without one.
// Also gated by src/middleware/prefixes.ts's ROUTE_RULES ('/api/wizard'),
// but that's defense-in-depth — keep this inline check too (see prefixes.ts).

import type { APIRoute } from 'astro';
import { createItem, ItemInputError } from '../../../lib/wizard';
import { ProductKindConflictError } from '../../../lib/wizardArticles';
import { requireAdmin } from '../../../lib/http';
import { formText, readProductChoice, resolveProductChoice } from '../../../lib/articleCreateForm';
import { withUnpublishedNotice } from '../../../lib/wizardRoutes';

export const POST: APIRoute = async ({ request, redirect, locals, url }) => {
	const forbidden = requireAdmin(locals);
	if (forbidden) return forbidden;

	const form = await request.formData();
	const choice = readProductChoice(form);
	if (choice.kind === 'invalid') return new Response('Choose a product, or name the new one', { status: 400 });
	if (choice.kind === 'none' && !formText(form, 'name')) return new Response('Item name is required', { status: 400 });

	try {
		const productId = await resolveProductChoice(choice);
		const { unpublished } = await createItem({ name: formText(form, 'name'), imageUrl: formText(form, 'imageUrl') || null, productId, variantValue: formText(form, 'variantValue') });
		return redirect(
			withUnpublishedNotice(productId ? `/admin/products?open=${productId}#product-${productId}` : '/admin/products#needs-product', url.origin, unpublished),
		);
	} catch (error) {
		if (error instanceof ProductKindConflictError) return new Response('That product holds kits. An item needs a product of items, or a new one.', { status: 409 });
		if (error instanceof ItemInputError) return new Response(error.message, { status: 400 });
		throw error;
	}
};
