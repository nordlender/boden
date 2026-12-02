// Also gated by src/middleware/prefixes.ts's ROUTE_RULES — see items.ts.
// Single-item attribute edit — docs/schema.md's "attribute editing entry
// points" (single-item half), submitted from the small per-attribute form
// revealed by the {edit_icon} in the details box. Bulk editing is
// attributes/bulk.ts.

import { setItemAttributeValue } from '../../../lib/wizard';
import { isPositiveInteger, safeRedirectTarget, withRole } from '../../../lib/http';

export const POST = withRole('admin', async ({ request, redirect, url }) => {
	const form = await request.formData();
	const itemId = Number(form.get('itemId'));
	const key = form.get('key')?.toString().trim();
	const value = form.get('value')?.toString() ?? '';

	if (!isPositiveInteger(itemId) || !key) {
		return new Response('Item and attribute key are required', { status: 400 });
	}

	try {
		await setItemAttributeValue(itemId, key, value);
	} catch (err) {
		const message = err instanceof Error ? err.message : 'Could not save attribute';
		return new Response(message, { status: 400 });
	}

	return redirect(safeRedirectTarget(form, url.origin));
});
