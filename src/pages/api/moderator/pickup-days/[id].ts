// Also gated by src/middleware/prefixes.ts's ROUTE_RULES — see index.ts's
// sibling route for why this inline check stays anyway.

import { deleteSingleDay } from '../../../../lib/pickupDays';
import { json, jsonError, parseIdParam, withRole } from '../../../../lib/http';

export const DELETE = withRole('moderator', ({ params }, user) => {
	const id = parseIdParam(params.id);
	if (id === null) return jsonError('invalid_id', 400);

	// Ownership (and kind: 'single') is enforced inside deleteSingleDay's own
	// WHERE clause, not just checked here — a moderator can never delete
	// another moderator's offer or a recurring-generated day by id, even if
	// they know/guess it.
	const result = deleteSingleDay(id, user.id);
	if (!result.ok) {
		// 'assigned': a scheduled order has this window as its confirmed
		// pick-up/return time (#369) — PickupDayDeleteButton lists the codes.
		return result.error === 'assigned' ? json(result, 409) : jsonError('not_found', 404);
	}

	return json({ ok: true });
});
