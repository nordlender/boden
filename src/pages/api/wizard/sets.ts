export const prerender = false;

// Also gated by src/middleware/prefixes.ts's ROUTE_RULES ('/api/wizard'),
// but that's defense-in-depth — keep this inline check too (see items.ts).

import { createSet } from '../../../lib/setWizard';
import { parseNamedEntityForm, safeRedirectTarget, withRole } from '../../../lib/http';

export const POST = withRole('admin', async ({ request, redirect, url }) => {
	const form = await request.formData();
	const fields = parseNamedEntityForm(form);
	if (!fields) {
		return new Response('Set name is required', { status: 400 });
	}

	await createSet(fields);
	return redirect(safeRedirectTarget(form, url.origin, '/admin/sets'));
});
