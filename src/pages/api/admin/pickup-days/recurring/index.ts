// Also gated by src/middleware/prefixes.ts's ROUTE_RULES
// ('/api/admin/pickup-days') — defense-in-depth, keep this inline check too.

import { createRecurringRule, isValidTimeString } from '../../../../../lib/pickupDays';
import { isIsoDate } from '../../../../../lib/dates';
import { json, jsonError, readJson, withRole } from '../../../../../lib/http';

export const POST = withRole('admin', async ({ request }, user) => {
	const body = await readJson(request);
	if (!body) return jsonError('invalid_body', 400);

	const { weekday, startTime, endTime, startDate, endDate } = body;

	if (
		typeof weekday !== 'number' ||
		!Number.isInteger(weekday) ||
		weekday < 0 ||
		weekday > 6 ||
		typeof startTime !== 'string' ||
		!isValidTimeString(startTime) ||
		typeof endTime !== 'string' ||
		!isValidTimeString(endTime) ||
		endTime <= startTime ||
		typeof startDate !== 'string' ||
		!isIsoDate(startDate) ||
		typeof endDate !== 'string' ||
		!isIsoDate(endDate) ||
		endDate < startDate
	) {
		return jsonError('invalid_rule', 400);
	}

	const rule = await createRecurringRule({
		createdByUserId: user.id,
		weekday,
		startTime,
		endTime,
		startDate,
		endDate,
	});

	return json({ ok: true, rule });
});
