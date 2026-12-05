// /api/wizard/items/preview and /api/wizard/kits/preview: what a Delete
// (`action=archive`) or a Set product (`action=set-product`, with
// `productId`) of the selected rows would do: kits that lose items, and
// products the publish rule would unpublish. Runs the real write and rolls
// it back (lib/productGuard.ts's preview()), so the warning can't drift
// from what happens. Same form fields as the action itself; answers JSON.
// Also gated by src/middleware/prefixes.ts's ROUTE_RULES — see ../items.ts.

import type { APIRoute } from 'astro';
import { archiveArticlesTx, ProductKindConflictError } from '../../../../lib/wizardArticles';
import { setItemsProductTx } from '../../../../lib/wizard';
import { setKitsProductTx } from '../../../../lib/kitWizard';
import { preview, type Consequences } from '../../../../lib/productGuard';
import { readArticleRequest } from '../../../../lib/wizardRoutes';
import { isPositiveInteger } from '../../../../lib/http';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

export const POST: APIRoute = async (context) => {
	const req = await readArticleRequest(context);
	if (req instanceof Response) return req;
	const { route, form, ids } = req;
	if (ids.length === 0) return json({ error: `Select at least one ${route.kind}` }, 400);

	const action = form.get('action');
	let write: Parameters<typeof preview<Consequences>>[0];
	if (action === 'archive') {
		write = (tx) => archiveArticlesTx(tx, route.kind, ids);
	} else if (action === 'set-product') {
		const productId = Number(form.get('productId'));
		if (!isPositiveInteger(productId)) return json({ error: 'Choose a product' }, 400);
		write = route.kind === 'item' ? (tx) => setItemsProductTx(tx, ids, productId) : (tx) => setKitsProductTx(tx, ids, productId);
	} else {
		return json({ error: 'Unknown action' }, 400);
	}

	try {
		const result = preview(write);
		return json({ kits: result.kits.map(({ name, left }) => ({ name, left })), unpublished: result.unpublished.map(({ title, reasons }) => ({ title, reasons })) });
	} catch (error) {
		// The action itself would refuse this; the selection bar already
		// greys such products out.
		if (error instanceof ProductKindConflictError) return json({ error: error.message }, 409);
		return json({ error: 'Could not check' }, 400);
	}
};
