import type { APIRoute } from 'astro';
import { rescheduleOrder } from '../../../../lib/orders';
import { json, jsonError, readJson, requireUser } from '../../../../lib/http';
import { parseSlot } from '../../../../lib/timeSlots';

export const PATCH: APIRoute = async ({ params, request, locals }) => {
  const authError = requireUser(locals);
  if (authError) return authError;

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
  // New dates need new times; rescheduleOrder checks they are offered.
  const pickupTime = parseSlot(body.pickupTime);
  const returnTime = parseSlot(body.returnTime);
  if (!pickupTime || !returnTime) {
    return jsonError('invalid_time_slots', 400);
  }

  const result = await rescheduleOrder({
    orderCode: code,
    userId: locals.user!.id,
    fromDate,
    toDate,
    times: { pickup: pickupTime, return: returnTime },
  });

  if (!result.ok) {
    // 'not_found' also covers an order owned by someone else — don't leak
    // another member's order by distinguishing the two.
    let status = 409;
    if (result.error === 'not_found') status = 404;
    else if (result.error === 'invalid_dates' || result.error === 'invalid_time_slots') status = 400;
    return json(result, status);
  }

  return json(result);
};
