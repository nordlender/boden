import type { APIRoute } from 'astro';
import { getOrderDetail, markReturned } from '../../../../../lib/moderatorOrders';
import { parseIdParam, requireModerator } from '../../../../../lib/http';
import { checkCounts, mismatchQuery } from '../../../../../lib/blindCount';

export const POST: APIRoute = async ({ params, request, locals, redirect }) => {
	const forbidden = requireModerator(locals);
	if (forbidden) return forbidden;

	const orderId = parseIdParam(params.id);
	if (orderId === null) {
		return new Response('Invalid order id', { status: 400 });
	}

	const order = await getOrderDetail(orderId);
	if (!order) {
		return new Response('Order not found', { status: 404 });
	}

	const form = await request.formData();

	// The target is what was handed out at pickup (retrievedQuantity), read
	// fresh from the order — see src/lib/blindCount.ts.
	const { allMatch, counted } = checkCounts(
		order.items.map((item) => ({ orderItemId: item.orderItemId, target: item.retrievedQuantity ?? 0 })),
		form,
	);
	if (!allMatch) {
		return redirect(`/moderator/return/${orderId}?${mismatchQuery(counted)}`, 303);
	}

	const result = await markReturned(orderId, locals.user!.id);
	if (!result.ok) {
		// not_active is only reachable via a stale/tampered POST — the return
		// page already redirects away from a non-active order.
		// moderator_not_found means the signed-in moderator's user row vanished
		// mid-session.
		return new Response(result.error === 'not_active' ? 'Order is not active' : 'Moderator account not found', { status: 409 });
	}

	return redirect(`/moderator/retrieve/${orderId}?returned=1`, 303);
};
