// /api/wizard/items/archive and /api/wizard/kits/archive — `kind` picks the
// table (see lib/wizardRoutes.ts).
// Also gated by src/middleware/prefixes.ts's ROUTE_RULES — see ../items.ts.

import type { APIRoute } from 'astro';
import { archiveArticles } from '../../../../lib/wizardArticles';
import { readArticleRequest, withUnpublishedNotice } from '../../../../lib/wizardRoutes';
import { safeRedirectTarget } from '../../../../lib/http';

export const POST: APIRoute = async (context) => {
	const req = await readArticleRequest(context);
	if (req instanceof Response) return req;
	const { route, form, ids } = req;

	// Without this, a malformed submission (no valid ids) would no-op and
	// still redirect as if the archive succeeded.
	if (ids.length === 0) {
		return new Response(`Select at least one ${route.kind}`, { status: 400 });
	}

	let unpublished;
	try {
		// Deleted items also leave their kits; a product left with a blocking
		// issue is unpublished (lib/productGuard.ts).
		({ unpublished } = archiveArticles(route.kind, ids));
	} catch {
		// Same as set-image.ts: a clean 400 rather than a 500 carrying the raw
		// driver message (e.g. SQLITE_BUSY).
		return new Response(`Could not archive ${route.kind}s`, { status: 400 });
	}

	return context.redirect(withUnpublishedNotice(safeRedirectTarget(form, context.url.origin, route.fallback), context.url.origin, unpublished));
};
