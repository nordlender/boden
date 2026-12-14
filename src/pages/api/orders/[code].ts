import { json, jsonError, withRole } from '../../../lib/http';
import { deleteOrder } from '../../../lib/orders';
import { setOrderNotice } from '../../../lib/orderNotice';

export const DELETE = withRole('member', async ({ params, cookies }, user) => {
  const code = params.code;
  if (!code) {
    return jsonError('invalid_request', 400);
  }

  const result = await deleteOrder({ orderCode: code, userId: user.id });
  if (!result.ok) {
    // 'not_found' also covers an order owned by someone else — don't leak
    // another member's order by distinguishing the two.
    const status = result.error === 'not_found' ? 404 : 409;
    return json(result, status);
  }

  setOrderNotice(cookies, 'deleted', code);
  return json({ ok: true });
});
