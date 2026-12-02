import type { APIRoute } from 'astro';
import { confirmRetrieval, getOrderDetail } from '../../../../../lib/moderatorOrders';
import { parseIdParam, requireModerator } from '../../../../../lib/http';
import { checkCounts, mismatchQuery } from '../../../../../lib/blindCount';

export const POST: APIRoute = async ({ params, request, locals, redirect }) => {
	const forbidden = requireModerator(locals);
	if (forbidden) return forbidden;

	const orderId = parseIdParam(params.id);
	if (orderId === null) {
		return new Response('Invalid order id', { status: 400 });
	}

	const form = await request.formData();

	// Targets come from the DB, never the form — see src/lib/blindCount.ts.
	const order = await getOrderDetail(orderId);
	if (!order) {
		return new Response('Order is not acceptable for retrieval', { status: 409 });
	}

	// The order can leave 'scheduled' while the moderator is counting — most
	// commonly the member cancelling it (#371). Send them back to the hub,
	// which shows the order's current state (e.g. "Cancelled by member"),
	// rather than reporting a count result for an order that can't be handed out.
	const hub = `/moderator/retrieve/${orderId}`;
	if (order.status !== 'scheduled') {
		return redirect(hub, 303);
	}

	// confirmRetrieval's own per-line bounds check is defense in depth against
	// a stale/tampered POST, not where matching is normally decided.
	const { allMatch, counted } = checkCounts(
		order.items.map((item) => ({ orderItemId: item.orderItemId, target: item.requestedQuantity })),
		form,
	);
	if (!allMatch) {
		return redirect(`/moderator/retrieve/${orderId}/count?${mismatchQuery(counted)}`, 303);
	}

	const result = await confirmRetrieval(orderId, locals.user!.id, counted);
	if (!result.ok) {
		// not_acceptable: the order left 'scheduled' between the check above and
		// the write (member cancelled, another moderator confirmed) — the hub
		// shows what happened. The rest are only reachable via a stale/tampered
		// POST, or (moderator_not_found) a moderator whose user row vanished
		// mid-session.
		switch (result.error) {
			case 'not_acceptable':
				return redirect(hub, 303);
			case 'quantity_exceeds_requested':
				return new Response('Quantity exceeds requested', { status: 400 });
			case 'moderator_not_found':
				return new Response('Moderator account not found', { status: 409 });
		}
	}

	return redirect(`/moderator/retrieve/${orderId}?confirmed=1`, 303);
};
