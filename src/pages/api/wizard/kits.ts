export const prerender = false;

// Add → Kit. Same product choice as Add item, plus the kit's label (what
// members pick it by, its variant value) and optional starting contents
// (compItem[] / compQty[]). A blank name is derived from product + label.
// Also gated by src/middleware/prefixes.ts's ROUTE_RULES ('/api/wizard'),
// but that's defense-in-depth — keep this inline check too (see items.ts).

import type { APIRoute } from 'astro';
import { createKit, KitInputError } from '../../../lib/kitWizard';
import { ProductKindConflictError } from '../../../lib/wizardArticles';
import { isPositiveInteger, requireAdmin } from '../../../lib/http';
import { formText, readProductChoice, resolveProductChoice } from '../../../lib/articleCreateForm';
import { withUnpublishedNotice } from '../../../lib/wizardRoutes';

export const POST: APIRoute = async ({ request, redirect, locals, url }) => {
	const forbidden = requireAdmin(locals);
	if (forbidden) return forbidden;

	const form = await request.formData();
	const choice = readProductChoice(form);
	if (choice.kind === 'invalid') return new Response('Choose a product, or name the new one', { status: 400 });
	if (choice.kind === 'none' && !formText(form, 'name')) return new Response('Kit name is required', { status: 400 });

	const itemIds = form.getAll('compItem[]').map(Number);
	const quantities = form.getAll('compQty[]').map(Number);
	const components = itemIds.map((itemId, index) => ({ itemId, quantity: quantities[index] ?? 1 }));
	if (components.some((c) => !isPositiveInteger(c.itemId) || !isPositiveInteger(c.quantity))) {
		return new Response('Each item in the kit needs a whole-number quantity above zero', { status: 400 });
	}

	try {
		const productId = await resolveProductChoice(choice);
		const { unpublished } = await createKit({ name: formText(form, 'name'), imageUrl: formText(form, 'imageUrl') || null, productId, label: formText(form, 'label'), components });
		return redirect(
			withUnpublishedNotice(productId ? `/admin/products?open=${productId}#product-${productId}` : '/admin/products#needs-product', url.origin, unpublished),
		);
	} catch (error) {
		if (error instanceof ProductKindConflictError) return new Response('That product holds items. A kit needs a product of kits, or a new one.', { status: 409 });
		if (error instanceof KitInputError) return new Response(error.message, { status: 400 });
		throw error;
	}
};
