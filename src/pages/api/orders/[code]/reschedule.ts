import { rescheduleOrder } from '../../../../lib/orders';
import { json, jsonError, readJson, withRole } from '../../../../lib/http';

export const PATCH = withRole('member', async ({ params, request }, user) => {
  const code = params.code;
  if (!code) {
    return jsonError('invalid_request', 400);
  }

  const body = await readJson(request);
  if (!body) return jsonError('invalid_json', 400);

  const { fromDate, toDate } = body;
  if (typeof fromDate !== 'string' || !fromDate || typeof toDate !== 'string' || !toDate) {
    return jsonError('invalid_dates', 400);
  }

  const result = await rescheduleOrder({
    orderCode: code,
    userId: user.id,
    fromDate,
    toDate,
  });

  if (!result.ok) {
    // 'not_found' also covers an order owned by someone else — don't leak
    // another member's order by distinguishing the two.
    const status = result.error === 'not_found' ? 404 : result.error === 'invalid_dates' ? 400 : 409;
    return json(result, status);
  }

  return json(result);
});
