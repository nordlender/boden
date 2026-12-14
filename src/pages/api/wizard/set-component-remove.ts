export const prerender = false;

// Also gated by src/middleware/prefixes.ts's ROUTE_RULES — see items.ts.

import { removeSetComponent } from '../../../lib/setWizard';
import { requirePositiveIntFields, safeRedirectTarget, withRole } from '../../../lib/http';

export const POST = withRole('admin', async ({ request, redirect, url }) => {
	const form = await request.formData();
	const fields = requirePositiveIntFields(form, ['setId', 'itemId'] as const);
	if (!fields) {
		return new Response('A set and an item are required', { status: 400 });
	}

	await removeSetComponent(fields.setId, fields.itemId);
	return redirect(safeRedirectTarget(form, url.origin, '/admin/sets'));
});
