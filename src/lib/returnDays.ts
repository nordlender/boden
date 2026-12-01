// Date rule for the reservation calendar: the member picks a pick-up time and
// a return time from the slots of that day's pick-up windows
// (src/lib/timeSlots.ts), so both ends of the range must be pick-up days
// (#336), within the max rental length. Pure (no db), so the calendar's
// client script can use it; the server enforces the same rule through the
// time-slot check in src/lib/orders.ts.
import { daysInclusive } from './dates';

/**
 * Whether `date` can be the second click of a range whose first click was
 * `tentative`. Cally orders the two clicks, so either may end up as the
 * pick-up day; both must be pick-up days, and the range must fit in
 * `maxRangeDays`.
 */
export function isSecondClickAllowed(date: string, tentative: string, pickupDates: ReadonlySet<string>, maxRangeDays?: number): boolean {
	const [from, to] = date < tentative ? [date, tentative] : [tentative, date];
	if (maxRangeDays && daysInclusive(from, to) > maxRangeDays) return false;
	return pickupDates.has(from) && pickupDates.has(to);
}
