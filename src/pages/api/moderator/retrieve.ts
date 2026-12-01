// Also gated by src/middleware/prefixes.ts's ROUTE_RULES ('/api/moderator'),
// but that's defense-in-depth — keep this inline check too (see prefixes.ts).

import type { APIRoute } from 'astro';
import { getOrderIdByCode } from '../../../lib/moderatorOrders';
import { requireModerator } from '../../../lib/http';

export const POST: APIRoute = async ({ request, redirect, locals }) => {
	const forbidden = requireModerator(locals);
	if (forbidden) return forbidden;

	const form = await request.formData();
	// The input allows an optional leading "#" (e.g. "#23ABM") as a nod to
	// how order codes are displayed elsewhere — strip it, and any whitespace
	// (a code read aloud is easily typed as "23 ABM"), so "#23ABM", "23 ABM"
	// and "23ABM" all resolve.
	const code = form
		.get('code')
		?.toString()
		.replace(/[#\s]/g, '')
		.toUpperCase();

	const orderId = code ? await getOrderIdByCode(code) : null;
	if (!orderId) {
		return redirect('/moderator/retrieve?error=not_found', 303);
	}

	return redirect(`/moderator/retrieve/${orderId}`, 303);
};
