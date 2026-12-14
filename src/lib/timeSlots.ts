// Pure HH:MM time-slot helpers, no db access, so they can run anywhere (API
// routes, lib code, client scripts). A member picks one pick-up time (on the
// order's fromDate) and one return time (on its toDate) from the slots of
// that day's pick-up windows: every SLOT_MINUTES from the window's start, the
// end itself not included — a 19:00-20:00 window offers 19:00, 19:15, 19:30
// and 19:45. Stored as orders.pickupTime / returnTime.

const TIME_FORMAT = /^([01]\d|2[0-3]):[0-5]\d$/;

export const SLOT_MINUTES = 15;

/** A pick-up window's opening hours, HH:MM 24h, start < end (same day). */
export interface WindowTimes {
	startTime: string;
	endTime: string;
}

export type SlotKind = 'pickup' | 'return';

/** A member's chosen times: pick-up on fromDate, return on toDate. */
export interface OrderSlots {
	pickup: string;
	return: string;
}

/** The Oslo wall clock, as timeNowOslo (src/lib/dates.ts) returns it. */
export interface OsloNow {
	date: string;
	time: string;
}

export function isValidTimeString(value: string): boolean {
	return TIME_FORMAT.test(value);
}

/** Minutes since midnight for an HH:MM string. Assumes a valid time. */
export function timeToMinutes(value: string): number {
	const [hours, minutes] = value.split(':').map(Number);
	return hours * 60 + minutes;
}

export function minutesToTime(minutes: number): string {
	return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}

/** The window's slots, earliest first: its start, then every SLOT_MINUTES before its end. */
export function slotsInWindow(window: WindowTimes): string[] {
	if (!isValidTimeString(window.startTime) || !isValidTimeString(window.endTime)) return [];
	const slots: string[] = [];
	const end = timeToMinutes(window.endTime);
	for (let minutes = timeToMinutes(window.startTime); minutes < end; minutes += SLOT_MINUTES) {
		slots.push(minutesToTime(minutes));
	}
	return slots;
}

export function windowOffersSlot(window: WindowTimes, time: string): boolean {
	return slotsInWindow(window).includes(time);
}

/** Every slot the windows offer, de-duplicated and sorted. */
export function slotsForWindows(windows: readonly WindowTimes[]): string[] {
	return [...new Set(windows.flatMap(slotsInWindow))].sort((a, b) => a.localeCompare(b));
}

/** A slot that has started (or a day that is over) can't be chosen any more. */
export function hasSlotPassed(date: string, time: string, now: OsloNow): boolean {
	return date < now.date || (date === now.date && time <= now.time);
}

/** The window's slots on `date` a member can still choose at `now`. */
export function openSlotsInWindow(window: WindowTimes, date: string, now: OsloNow): string[] {
	return slotsInWindow(window).filter((time) => !hasSlotPassed(date, time, now));
}

/**
 * Whether the window on `date` still has a slot to choose at `now`. Its
 * last slot starts SLOT_MINUTES before its end, so a window can be open
 * (not yet ended) with nothing left to pick.
 */
export function hasOpenSlot(window: WindowTimes, date: string, now: OsloNow): boolean {
	return openSlotsInWindow(window, date, now).length > 0;
}

export type OrderSlotError =
	| { kind: SlotKind; error: 'missing' }
	// Not a slot of any window on that day (or the day has no window).
	| { kind: SlotKind; error: 'not_offered' }
	// On today (Europe/Oslo) and already started.
	| { kind: SlotKind; error: 'already_passed' }
	// Same-day rental whose return time isn't after the pick-up time.
	| { kind: 'return'; error: 'return_before_pickup' };

export type ValidateOrderSlotsResult = { ok: true; slots: OrderSlots } | { ok: false; detail: OrderSlotError };

/**
 * Checks a member's chosen times against the windows on each date: each must
 * be a slot one of that day's windows offers and must not have started yet
 * (`now`, Oslo), and on a same-day rental the return time must come after
 * the pick-up time. Pure, so the picker runs the same checks client-side.
 */
export function validateOrderSlots(
	slots: { pickup?: string | null; return?: string | null },
	dates: { fromDate: string; toDate: string },
	windows: { pickup: readonly WindowTimes[]; return: readonly WindowTimes[] },
	now: OsloNow,
): ValidateOrderSlotsResult {
	for (const kind of ['pickup', 'return'] as const) {
		const time = slots[kind];
		if (!time) return { ok: false, detail: { kind, error: 'missing' } };
		if (!windows[kind].some((window) => windowOffersSlot(window, time))) return { ok: false, detail: { kind, error: 'not_offered' } };
		const date = kind === 'pickup' ? dates.fromDate : dates.toDate;
		if (hasSlotPassed(date, time, now)) return { ok: false, detail: { kind, error: 'already_passed' } };
	}
	const chosen = { pickup: slots.pickup!, return: slots.return! };
	if (dates.fromDate === dates.toDate && chosen.return <= chosen.pickup) {
		return { ok: false, detail: { kind: 'return', error: 'return_before_pickup' } };
	}
	return { ok: true, slots: chosen };
}

/** A member-facing sentence for a validateOrderSlots error. */
export function orderSlotErrorMessage(error: OrderSlotError): string {
	const which = error.kind === 'pickup' ? 'pick-up' : 'return';
	switch (error.error) {
		case 'missing':
			return `Choose a ${which} time.`;
		case 'not_offered':
			return `Your ${which} time is no longer offered that day — choose another.`;
		case 'already_passed':
			return `Your ${which} time today has already passed — choose a later one.`;
		case 'return_before_pickup':
			return 'For a same-day rental, the return time must be after the pick-up time.';
	}
}

/** A submitted time field: a valid HH:MM string, or null. */
export function parseSlot(value: unknown): string | null {
	return typeof value === 'string' && isValidTimeString(value) ? value : null;
}
