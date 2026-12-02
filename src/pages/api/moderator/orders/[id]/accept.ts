import { acceptOrder } from '../../../../../lib/moderatorOrders';
import { parseIdParam, withRole } from '../../../../../lib/http';

export const POST = withRole('moderator', async ({ params, redirect }) => {
	const orderId = parseIdParam(params.id);
	if (orderId === null) {
		return new Response('Invalid order id', { status: 400 });
	}

	const result = await acceptOrder(orderId);
	if (!result.ok) {
		// Only reachable via a stale/tampered POST — the review page already
		// hides the Accept button once an order has been reviewed.
		return new Response('Order is not pending review', { status: 409 });
	}

	return redirect('/moderator/requests', 303);
});
