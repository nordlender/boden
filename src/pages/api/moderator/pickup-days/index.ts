// Also gated by src/middleware/prefixes.ts's ROUTE_RULES ('/api/moderator'),
// but that's defense-in-depth — keep this inline check too (see prefixes.ts).
// Reachable by admins too (withRole goes through hasRole, which treats
// admin as at-least-moderator) — the admin page's calendar reuses this same endpoint
// for its own single-day submissions, see src/pages/admin/pickup-days.astro.

import { createSingleDays, isValidDateString, isValidTimeString } from '../../../../lib/pickupDays';
import { json, jsonError, readJson, withRole } from '../../../../lib/http';
import { isStaffUser } from '../../../../lib/staffUsers';

interface SelectedDayInput {
	date: string;
	startTime: string;
	endTime: string;
	where: string;
}

function isValidDay(day: unknown): day is SelectedDayInput {
	if (!day || typeof day !== 'object') return false;
	const { date, startTime, endTime, where } = day as Record<string, unknown>;
	return (
		typeof date === 'string' &&
		isValidDateString(date) &&
		typeof startTime === 'string' &&
		isValidTimeString(startTime) &&
		typeof endTime === 'string' &&
		isValidTimeString(endTime) &&
		endTime > startTime &&
		typeof where === 'string' &&
		where.trim().length > 0
	);
}

export const POST = withRole('moderator', async ({ request }, user) => {
	const body = await readJson(request);
	if (!body) return jsonError('invalid_body', 400);

	const days = body.days;
	if (!Array.isArray(days) || days.length === 0 || !days.every(isValidDay)) {
		return jsonError('invalid_days', 400);
	}

	// Optional "For": register the days on a colleague's behalf. Must be
	// someone who can cover a pick-up day (see listStaffUsers).
	const forUserId = body.forUserId ?? user.id;
	if (typeof forUserId !== 'string' || (forUserId !== user.id && !isStaffUser(forUserId))) {
		return jsonError('invalid_user', 400);
	}

	await createSingleDays(
		forUserId,
		days.map((day) => ({ date: day.date, startTime: day.startTime, endTime: day.endTime, where: day.where.trim() })),
		user.id,
	);

	return json({ ok: true });
});
