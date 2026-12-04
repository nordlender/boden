// Also gated by src/middleware/prefixes.ts's ROUTE_RULES — defense-in-depth.

import { deleteRecurringRule } from '../../../../../lib/pickupDays';
import { json, jsonError, parseIdParam, withRole } from '../../../../../lib/http';

export const DELETE = withRole('admin', async ({ params }) => {
	const id = parseIdParam(params.id);
	if (id === null) return jsonError('invalid_id', 400);

	// Cascades to every generated pickup_days row (see schema.ts) — no
	// separate cleanup needed here.
	const deleted = await deleteRecurringRule(id);
	if (!deleted) {
		return jsonError('not_found', 404);
	}

	return json({ ok: true });
});
