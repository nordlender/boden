export const prerender = false;

// Also gated by src/middleware/prefixes.ts's ROUTE_RULES — see items.ts.

import { updateSetComponentQuantity } from '../../../lib/setWizard';
import { requirePositiveIntFields, safeRedirectTarget, withRole } from '../../../lib/http';

export const POST = withRole('admin', async ({ request, redirect, url }) => {
	const form = await request.formData();
	const fields = requirePositiveIntFields(form, ['setId', 'itemId', 'quantity'] as const);
	if (!fields) {
		return new Response('A set, an item, and a positive quantity are required', { status: 400 });
	}

	await updateSetComponentQuantity(fields.setId, fields.itemId, fields.quantity);
	return redirect(safeRedirectTarget(form, url.origin, '/admin/sets'));
});
