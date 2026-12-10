export const prerender = false;

// Also gated by src/middleware/prefixes.ts's ROUTE_RULES — see items.ts.

import { setSetLabel } from '../../../lib/setWizard';
import { isPositiveInteger, safeRedirectTarget, withRole } from '../../../lib/http';

export const POST = withRole('admin', async ({ request, redirect, url }) => {
	const form = await request.formData();
	const setId = Number(form.get('setId'));
	const label = String(form.get('label') ?? '');

	if (!isPositiveInteger(setId)) {
		return new Response('A valid set is required', { status: 400 });
	}

	await setSetLabel(setId, label);
	return redirect(safeRedirectTarget(form, url.origin, '/admin/sets'));
});
