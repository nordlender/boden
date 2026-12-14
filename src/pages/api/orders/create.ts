import { fetchOwnMemberFeeStatus } from '../../../lib/blocFeeStatus';
import { getCart, loadCart, wipeCart } from '../../../lib/cart';
import { isCartId, parseCartEntries, sameSnapshot } from '../../../lib/cartEntries';
import { createOrder, findOrderCodeForCart, type CreateOrderResult } from '../../../lib/orders';
import { parseMobile } from '../../../lib/phone';
import { isValidDateRange } from '../../../lib/reservation';
import { redirectWithError, withRole } from '../../../lib/http';
import { parseSlot } from '../../../lib/timeSlots';

export const POST = withRole('member', async ({ request, cookies, redirect }, user) => {
  const userId = user.id;

  const form = await request.formData();

  // The cart the member confirmed on /reservation/confirm: its id and the
  // lines shown there, posted by CartNextButton.astro.
  const cartId = form.get('cartId')?.toString();
  const cartEntries = parseCartEntries(form.get('cartEntries')?.toString() ?? '');
  if (!isCartId(cartId) || cartEntries === null) {
    return redirect(redirectWithError('/reservation', 'order_failed'));
  }

  // After every submitted order the cookie is wiped (wipeCart), so the
  // ordered cart id is never reused. If the cookie still holds it — the
  // order's response never arrived, or a cart write that raced the order
  // put it back — wipe it now, or every later checkout would land here.
  const wipeIfOrdered = () => {
    if (getCart(cookies).id === cartId) wipeCart(cookies);
  };

  // Already ordered (double-click, Back + resubmit, a retried request):
  // show the order it already became.
  const existingOrderCode = await findOrderCodeForCart(userId, cartId);
  if (existingOrderCode) {
    wipeIfOrdered();
    return redirect(`/checkout/success?order=${existingOrderCode}`, 303);
  }

  // Only order exactly what the member confirmed: if the cart changed since
  // (another tab, a newer order), send them back to see it.
  const current = await loadCart(cookies);
  if (!sameSnapshot(current, { cartId, entries: cartEntries })) {
    return redirect(redirectWithError('/reservation', 'cart_changed'));
  }
  if (cartEntries.length === 0) {
    return redirect(redirectWithError('/reservation', 'cart_empty'));
  }

  const note = form.get('note')?.toString().trim() || null;
  const fromDate = form.get('fromDate')?.toString() ?? '';
  const toDate = form.get('toDate')?.toString() ?? '';
  if (!isValidDateRange({ from: fromDate, to: toDate })) {
    return redirect(redirectWithError('/reservation', 'invalid_dates'));
  }
  // The member's chosen pick-up/return times (HH:MM). createOrder checks
  // they are slots of that day's pick-up windows.
  const pickupTime = parseSlot(form.get('pickupTime')?.toString());
  const returnTime = parseSlot(form.get('returnTime')?.toString());
  if (!pickupTime || !returnTime) {
    return redirect(redirectWithError('/reservation', 'invalid_time_slots'));
  }

  // Snapshot of the checkout form's contact fields, persisted on the order
  // (see schema.ts's orders.contactName doc comment) — independent of the
  // member's live profile, which can change later.
  const contactName = form.get('name')?.toString().trim() ?? '';
  const contactEmail = form.get('email')?.toString().trim() ?? '';
  // E.164 from /reservation/confirm; re-checked since the form can be forged
  // (a valid E.164 number parses the same whatever the country).
  const mobile = parseMobile(form.get('mobile')?.toString(), form.get('mobileCountry')?.toString());
  if (!mobile.ok) {
    return redirect(redirectWithError('/reservation', 'invalid_mobile'));
  }
  const contactMobile = mobile.e164;

  // Every submitter must accept the liability disclaimer (see #134). Enforced
  // here rather than trusting the form's `required` attribute; the acceptance
  // timestamp is persisted on the order for moderators to see.
  const disclaimerAccepted = form.get('disclaimerAccepted') === 'on';
  if (!disclaimerAccepted) {
    return redirect(redirectWithError('/reservation', 'disclaimer_required'));
  }

  // Snapshot of bloc's fee/membership status (see schema.ts's
  // orders.hasUnpaidFees/userIsMember doc comment), fetched server-side from
  // GetMemberFeeStatus (src/lib/blocFeeStatus.ts) at submit time — never taken
  // from the posted form, whose readonly inputs a member could forge. null
  // (Unknown) if the call failed. After the cheap validation redirects so
  // those never wait on bloc.
  const { hasUnpaidFees, userIsMember } = await fetchOwnMemberFeeStatus(request);

  const result = await createOrder({
    userId,
    role: user.role,
    note,
    cartEntries,
    cartId,
    fromDate,
    toDate,
    times: { pickup: pickupTime, return: returnTime },
    contactName,
    contactEmail,
    contactMobile,
    hasUnpaidFees,
    userIsMember,
    disclaimerAccepted,
  });
  if (!result.ok) {
    // A concurrent submit of the same cart got there first (see
    // orders.ts's insertOrder) — same outcome as the check above.
    if (result.error === 'already_ordered' && result.orderCode) {
      wipeIfOrdered();
      return redirect(`/checkout/success?order=${result.orderCode}`, 303);
    }
    return redirect(redirectWithError('/reservation', reservationErrorCode(result.error)));
  }

  wipeCart(cookies);
  return redirect(`/checkout/success?order=${result.orderCode}`, 303);
});

// The /reservation?error= code (see its errorMessages) for a failed order.
function reservationErrorCode(error: Extract<CreateOrderResult, { ok: false }>['error']): string {
  switch (error) {
    // Re-checked at insert time (see orders.ts's insertOrder) and found the
    // member's cart/dates changed since the last availability preview.
    case 'unavailable':
      return 'unavailable';
    // Defense-in-depth only — orders.userId's FK didn't resolve for
    // locals.user.id, which upsertUser guarantees exists in normal operation.
    // See orders.ts's createOrder.
    case 'user_not_found':
      return 'account_not_found';
    // Every line was dropped as unrentable (archived item/set) — see
    // orders.ts. Distinct from the 'cart_empty' check above, where the
    // confirmed cart itself was empty.
    case 'empty_cart':
      return 'items_unrentable';
    // 'invalid_time_slots': a chosen time isn't offered any more (its window
    // was removed or changed since the member chose it) or has passed.
    case 'invalid_dates':
    case 'invalid_time_slots':
      return error;
    // Another member's order already has this cart id (the same member's
    // goes to that order above) — see #428.
    default:
      return 'order_failed';
  }
}
