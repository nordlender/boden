import { createMessage } from '../../../lib/messages';
import { getUnit } from '../../../lib/units';
import { isPositiveInteger, redirectWithError, safeRedirectTarget, withRole } from '../../../lib/http';

// Posts a hub-board message, or — when the form has a `unitId` — a note on
// that unit (see the `messages` table comment in src/db/schema.ts). Same
// rules for both: any moderator may post.
export const POST = withRole('moderator', async ({ request, redirect, url }, user) => {
	const form = await request.formData();
	const content = form.get('content')?.toString() ?? '';
	const redirectTo = safeRedirectTarget(form, url.origin, '/admin');

	let unitId: number | null = null;
	if (form.has('unitId')) {
		unitId = Number(form.get('unitId'));
		if (!isPositiveInteger(unitId) || !(await getUnit(unitId))) return new Response('Unit not found', { status: 404 });
	}

	const posted = await createMessage(content, user.name ?? user.email, user.id, unitId);
	if (!posted) return redirect(redirectWithError(redirectTo, 'empty_message'));
	return redirect(redirectTo);
});
